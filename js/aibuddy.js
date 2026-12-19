/* ===== AI 解说助手 · 小茉莉（本地关键词导航，不接 API） ===== */
(function(){
  "use strict";
  var root=document.getElementById('aiBuddy');
  if(!root) return;
  var fab=document.getElementById('aiBuddyFab');
  var bubble=document.getElementById('aiBuddyBubble');
  var bubbleText=document.getElementById('aiBubbleText');
  var panel=document.getElementById('aiBuddyPanel');
  var labelEl=document.getElementById('aiBuddyPageLabel');
  var tipEl=document.getElementById('aiBuddyTip');
  var actionsEl=document.getElementById('aiBuddyActions');
  var chipsEl=document.getElementById('aiBuddyChips');
  var answerEl=document.getElementById('aiBuddyAnswer');
  var avatar=document.getElementById('aiBuddyAvatar');
  var logEl=document.getElementById('aiChatLog');
  var inputEl=document.getElementById('aiChatInput');
  var sendEl=document.getElementById('aiChatSend');
  var suggestEl=document.getElementById('aiSuggest');
  var fabImg=fab?fab.querySelector('img'):null;
  /* 状态/表情注册表：状态名 -> 图片地址（由补丁脚本注入 data URI） */
  var MOOD_IMG={"default": "images/985865edcd8de978.png", "happy": "images/c9323183b1e8dfdc.png", "talk": "images/83e4b19f8cab04bb.png", "confused": "images/58e12f7e0f3b229d.png"};
  var currentMood='default';
  var moodTimer=null;
  function setMood(name){
    name=name||'default';
    currentMood=name;
    root.dataset.mood=name;
    var src=MOOD_IMG[name]||MOOD_IMG['default']||(fabImg?fabImg.src:'');
    if(fabImg) fabImg.src=src;
    if(avatar) avatar.style.backgroundImage='url("'+src+'")';
    fab.classList.toggle('mood-confused', name==='confused');
  }
  /* 临时表情：若干秒后自动回到默认（说话/庆祝等持续状态除外） */
  function flashMood(name, ms){
    setMood(name);
    if(name==='happy'){
      fab.classList.remove('celebrate'); void fab.offsetWidth; fab.classList.add('celebrate');
    }
    if(moodTimer) clearTimeout(moodTimer);
    moodTimer=setTimeout(function(){ setMood('default'); }, ms||2500);
  }
  if(avatar && fab){ avatar.style.backgroundImage='url("'+fab.querySelector('img').src+'")'; }

  var PAGE_LABEL={home:'首页',sites:'八处胜迹',culture:'民俗文化',food:'特色美食',trail:'我的足迹',cover:'景点封面',point:'点位详情',games:'趣味游戏'};
  var TIPS={
    home:'选一处景点开始，或直接告诉我你想去哪。',
    sites:'拖动地图平移，点建筑吊牌查看详情。',
    culture:'闽剧、评话、拗九节等民俗，左右滑动翻看。',
    food:'鱼丸、肉燕、佛跳墙，滑动看看福州滋味。',
    trail:'已读内容、收集品和印章进度都记在这里。',
    cover:'看讲解、打开 3D 场景，读完点位可答题盖章。',
    point:'点开知识点卡片和发光收集品，记入足迹。',
    games:'点开封面下方的「开始游戏」，糖画与油纸伞都能亲手试一试。'
  };
  var currentPage='home';
  var currentSite=null;
  var bubbleTimer=null;
  var seenPages={};
  var chatHistory=[];
  var DRAG_KEY='aiBuddyPos';
  var DOCK_KEY='aiBuddyDock';
  var DOCK_VISIBLE=56;
  var DOCK_THRESHOLD=38;
  var wasDocked=false, dockSide=null;
  var dragging=false, moved=false, justDragged=false;
  var dragSX=0, dragSY=0, dragOX=0, dragOY=0;

  /* 本地可跳转的页面与关键词 */
  var PAGES=[
    {nav:'home', label:'首页', words:['首页','主页','回首页','回到首页','主页面','开头']},
    {nav:'sites', label:'八处胜迹地图', words:['地图','胜迹','景点分布','路线图','景点','去哪玩','逛景点','八个站','八站','路线']},
    {nav:'culture', label:'民俗文化', words:['民俗','文化','闽剧','评话','拗九','节日','习俗','传统','戏曲','过节']},
    {nav:'food', label:'特色美食', words:['美食','小吃','鱼丸','肉燕','佛跳墙','吃什么','吃的','味道','点心','元宵','菜']},
    {nav:'games', label:'趣味小游戏', words:['游戏','小游戏','趣味游戏','玩游戏','玩一玩','糖画','油纸伞','手作','非遗','小制作']},
    {nav:'trail', label:'我的足迹', words:['足迹','进度','收藏','印章','集章','袋子','背包','我的东西']}
  ];
  var SUGGEST=[
    '去三坊七巷','看看于山白塔','上下杭怎么走','三坊七巷简介',
    '西禅寺古树','民俗文化','特色美食','趣味小游戏','我的进度','查看日记'
  ];
  /* 固定景点索引：不依赖页面内 SITES 的作用域，保证关键词一定能直达 */
  var SITE_INDEX=[
    {id:'sanfang', name:'三坊七巷', short:'坊巷', alias:['三坊','七巷','南后街','林觉民','严复故居']},
    {id:'yushan', name:'于山白塔', short:'于山', alias:['白塔','定光寺','戚公祠','状元峰','平远台','大士殿']},
    {id:'shangxia', name:'上下杭', short:'上下杭', alias:['双杭','三通桥','张真君','尚书庙','星安桥','金银里','建郡会馆']},
    {id:'yantai', name:'烟台山', short:'烟台山', alias:['洋楼','石厝教堂','乐群楼','领事馆','乐群路','爱情岛' ]},
    {id:'hualin', name:'华林寺', short:'华林', alias:['华林寺大殿','斗拱','梭柱','榫卯','驼峰梁架']},
    {id:'xichan', name:'西禅寺', short:'西禅', alias:['西禅','宋荔','报恩塔','罗汉堂','玉佛楼','观音阁','大雄宝殿']},
    {id:'minjiang', name:'闽江之心', short:'闽江', alias:['闽江','中洲岛','爱情岛','解放大桥','青年会','闽江文化展馆','青年天桥']},
    {id:'gushan', name:'鼓山涌泉寺', short:'鼓山', alias:['鼓山','涌泉寺','陶塔','天王殿','摩崖石刻','喝水岩','放生池','山门群']}
  ];

  function clamp(v,min,max){ return Math.min(Math.max(v,min),max); }
  function norm(s){ return String(s||'').replace(/\s+/g,'').toLowerCase(); }
  /* 编辑距离（错别字/漏字/近形字兜底） */
  function lev(a,b){
    var m=a.length,n=b.length,d=[],i,j;
    for(i=0;i<=m;i++) d[i]=[i];
    for(j=0;j<=n;j++) d[0][j]=j;
    for(i=1;i<=m;i++) for(j=1;j<=n;j++){
      d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    }
    return d[m][n];
  }
  function sim(a,b){
    a=norm(a); b=norm(b);
    if(!a||!b) return 0;
    if(a===b) return 1;
    if(a.indexOf(b)>=0||b.indexOf(a)>=0) return 0.9;
    return 1-lev(a,b)/Math.max(a.length,b.length);
  }
  function loadSavedPos(){
    try{
      var p=JSON.parse(localStorage.getItem(DRAG_KEY));
      if(p && typeof p.left==='number' && typeof p.top==='number'){
        root.style.left=p.left+'px'; root.style.top=p.top+'px';
        root.style.right='auto'; root.style.bottom='auto';
      }
    }catch(e){}
  }
  function savePos(){
    try{
      localStorage.setItem(DRAG_KEY, JSON.stringify({
        left:parseFloat(root.style.left)||0, top:parseFloat(root.style.top)||0
      }));
    }catch(e){}
  }
  function currentBuddyTop(){
    var t=parseFloat(root.style.top);
    if(!isFinite(t)){ t=root.getBoundingClientRect().top; }
    var fh=fab.offsetHeight||140;
    return clamp(t, 12, Math.max(12, window.innerHeight-fh-12));
  }
  function dockTo(side, save){
    if(!side) return;
    closePanel();
    var fw=fab.offsetWidth||140;
    var visible=Math.min(DOCK_VISIBLE, Math.max(44, fw*0.42));
    var off=Math.max(0, fw-visible);
    var top=currentBuddyTop();
    root.classList.add('edge-docked');
    root.dataset.edge=side;
    root.style.top=top+'px'; root.style.bottom='auto';
    if(side==='right'){ root.style.left='auto'; root.style.right=(-off)+'px'; }
    else{ root.style.left=(-off)+'px'; root.style.right='auto'; }
    if(save){ try{ localStorage.setItem(DOCK_KEY, side); }catch(e){} }
  }
  function undockTo(left, top, remember){
    root.classList.remove('edge-docked');
    delete root.dataset.edge;
    var fw=fab.offsetWidth||140, fh=fab.offsetHeight||140;
    var vw=window.innerWidth, vh=window.innerHeight;
    root.style.left=clamp(left,0,Math.max(0,vw-fw))+'px';
    root.style.top=clamp(top,12,Math.max(12,vh-fh-12))+'px';
    root.style.right='auto'; root.style.bottom='auto';
    if(remember){ try{ localStorage.setItem(DOCK_KEY,'none'); }catch(e){} }
  }
  function popOut(side){
    var fw=fab.offsetWidth||140;
    var left=(side==='left') ? 22 : Math.max(0, window.innerWidth-fw-22);
    undockTo(left, currentBuddyTop(), true);
  }
  function maybeDock(){
    var r=root.getBoundingClientRect();
    if(r.left<=DOCK_THRESHOLD){ dockTo('left',true); return; }
    if(window.innerWidth-r.right<=DOCK_THRESHOLD){ dockTo('right',true); return; }
    try{ localStorage.setItem(DOCK_KEY,'none'); }catch(e){}
    savePos();
  }
  function initDock(){
    var saved=null;
    try{ saved=localStorage.getItem(DOCK_KEY); }catch(e){}
    if(saved==='left'||saved==='right') dockTo(saved,false);
    else if(saved==='none'){ root.classList.remove('edge-docked'); delete root.dataset.edge; }
    else dockTo('right',true);
  }
  loadSavedPos();
  initDock();

  function activePage(){
    var a=document.querySelector('.page.active');
    return a ? a.id.replace('page-','') : 'home';
  }
  function detectSite(){
    var cover=document.getElementById('page-cover');
    var point=document.getElementById('page-point');
    var rootEl=(cover && cover.classList.contains('active'))?cover:((point && point.classList.contains('active'))?point:null);
    if(!rootEl || typeof SITES==='undefined') return null;
    var h=rootEl.querySelector('h1,h2');
    var txt=h?h.textContent.trim():'';
    if(!txt) return null;
    var i,j;
    for(i=0;i<SITES.length;i++){ if(SITES[i].name===txt) return SITES[i]; }
    for(i=0;i<SITES.length;i++){
      for(j=0;j<SITES[i].points.length;j++){ if(SITES[i].points[j].name===txt) return SITES[i]; }
    }
    return null;
  }
  function showBubble(text, sticky){
    bubbleText.textContent=text;
    bubble.classList.add('show');
    if(bubbleTimer) clearTimeout(bubbleTimer);
    if(!sticky){ bubbleTimer=setTimeout(function(){ bubble.classList.remove('show'); }, 9000); }
  }
  function hideBubble(){ if(bubbleTimer) clearTimeout(bubbleTimer); bubble.classList.remove('show'); }

  function renderActions(){
    actionsEl.innerHTML='';
    function addBtn(label, fn){
      var b=document.createElement('button');
      b.type='button'; b.textContent=label;
      b.addEventListener('click', fn);
      actionsEl.appendChild(b);
    }
    if(currentPage!=='home') addBtn('回到首页', function(){ navigateTo('home'); });
    addBtn('我的足迹', function(){ navigateTo('trail'); });
    addBtn('查看日记', function(){ openDiaryView(); });
    addBtn('我的进度', function(){ pushMsg('assistant', progressReply()); });
    addBtn('全部景点', function(){ navigateTo('sites'); });
    addBtn('趣味游戏', function(){ navigateTo('games'); });
  }
  function renderChips(){
    chipsEl.innerHTML=''; answerEl.hidden=true; answerEl.textContent='';
    if(!currentSite) return;
    var points=currentSite.points.map(function(p){return p.name;}).join('、');
    var items=[
      {k:'简介', v:currentSite.desc},
      {k:'交通', v:currentSite.travel},
      {k:'看点', v:points}
    ];
    items.forEach(function(it){
      var c=document.createElement('button');
      c.type='button'; c.textContent=it.k;
      c.setAttribute('data-v', it.v);
      chipsEl.appendChild(c);
    });
  }

  /* ===== 本地关键词解析 ===== */
  function matchPage(q){
    var best=null, bestScore=0;
    for(var i=0;i<PAGES.length;i++){
      var w=PAGES[i].words;
      for(var j=0;j<w.length;j++){
        if(q.indexOf(w[j])>=0) return PAGES[i];
        var sc=sim(q,w[j]);
        if(sc>bestScore){ bestScore=sc; best=PAGES[i]; }
      }
    }
    return bestScore>=0.55?best:null;
  }
  function matchTarget(q){
    /* 第一段：站点名/简称被完整包含 → 判定为站点意图，避免站点名里的点位名把它带偏到点位 */
    var siteExact=null, exactScore=0;
    if(typeof SITES!=='undefined' && SITES && SITES.length){
      SITES.forEach(function(st){
        [st.name, st.short].forEach(function(h){
          if(!h) return;
          var hn=norm(h);
          if(q.indexOf(hn)>=0 && hn.length>exactScore){ exactScore=hn.length; siteExact={type:'site', site:{id:st.id,name:st.name}}; }
        });
      });
    }
    if(siteExact) return siteExact;

    /* 第二段：真实点位匹配（子串 + 模糊），命中点位就直达点位详情，不落到大景点封面 */
    var point=null, pointScore=0;
    if(typeof SITES!=='undefined' && SITES && SITES.length){
      for(var i=0;i<SITES.length;i++){
        var st=SITES[i];
        for(var p=0;p<st.points.length;p++){
          var pt=st.points[p];
          if(!pt.name) continue;
          var pn=norm(pt.name);
          var hit=q.indexOf(pn)>=0 || pn.indexOf(q)>=0;
          var sc=hit?0.92:sim(q,pt.name);
          if(sc>pointScore){ pointScore=sc; point={type:'point', site:{id:st.id,name:st.name}, pointIndex:p, point:pt}; }
        }
      }
    }
    if(point && pointScore>=0.55) return point;

    /* 第三段：都没命中时再做站点模糊兜底；SITES 不可用时退回内置索引 */
    var site=null, siteScore=0;
    if(typeof SITES!=='undefined' && SITES && SITES.length){
      SITES.forEach(function(st){
        [st.name, st.short].forEach(function(h){
          if(!h) return;
          var hn=norm(h);
          var hit=q.indexOf(hn)>=0 || hn.indexOf(q)>=0;
          var sc=hit?0.92:sim(q,h);
          if(sc>siteScore){ siteScore=sc; site={type:'site', site:{id:st.id,name:st.name}}; }
        });
      });
    } else {
      SITE_INDEX.forEach(function(s){
        var heads=[s.name,s.short].concat(s.alias||[]);
        heads.forEach(function(h){
          if(!h) return;
          var hn=norm(h);
          var hit=q.indexOf(hn)>=0 || hn.indexOf(q)>=0;
          var sc=hit?0.92:sim(q,h);
          if(sc>siteScore){ siteScore=sc; site={type:'site', site:{id:s.id,name:s.name}}; }
        });
      });
    }
    if(site && siteScore>=0.5) return site;
    return null;
  }
  var Q3D=['3d','模型','全屏','场景','全景','三维','立体'];
  function has3d(q){ for(var i=0;i<Q3D.length;i++){ if(q.indexOf(Q3D[i])>=0) return true; } return false; }
  var INFO_WORDS=['简介','介绍','怎么来','交通','路线','看点','有什么','历史','门票','方位','描述','概览','讲解','故事','特色','位置','在哪','多大','多久','攻略'];
  function hasInfo(q){ for(var i=0;i<INFO_WORDS.length;i++){ if(q.indexOf(INFO_WORDS[i])>=0) return true; } return false; }
  var SAY={
    hello:['你好','您好','嗨','哈喽','hello','早上好','下午好','晚上好','在吗'],
    thanks:['谢谢','感谢','辛苦了','多谢','谢啦'],
    bye:['再见','拜拜','下次聊','先走了']
  };
  function matchSay(q){
    for(var k in SAY){ for(var i=0;i<SAY[k].length;i++){ if(q.indexOf(SAY[k][i])>=0) return k; } }
    return null;
  }
  function classify(text){
    var q=norm(text);
    var say=matchSay(q);
    if(say) return {type:'say', say:say};
    if(/帮助|你会什么|你能做什么|怎么用|功能|会干啥|有什么功能/.test(q)) return {type:'help'};
    if(/全部景点|所有景点|景点列表|有哪些景点|菜单|八个站|八处|胜迹列表/.test(q)) return {type:'list'};
    if(/日记|手账|看日记|查看日记|我的日记|写日记|记日记/.test(q)) return {type:'viewdiary'};
    if(/进度|看了多少|集了几个|盖章|足迹|完成多少|学习进度|已读|印章数/.test(q)) return {type:'progress'};
    if(/糖画|熬糖/.test(q)) return {type:'opengame', key:'tanghua', label:'三坊七巷 · 糖画记'};
    if(/油纸伞|制伞|做伞/.test(q)) return {type:'opengame', key:'umbrella', label:'油纸伞制作记'};
    var target=matchTarget(q);
    if(target){
      if(hasInfo(q)) return {type:'info', site:target.site, point:target.point, target:target};
      if(has3d(q)) return {type:'3d', site:target.site};
      return target;
    }
    var pg=matchPage(q);
    if(pg) return {type:'page', nav:pg.nav, label:pg.label};
    return {type:'none'};
  }

  function sayReply(k){
    if(k==='thanks') return '不客气～祝你逛得开心！';
    if(k==='bye') return '再见啦，下次再来逛闽都胜迹～';
    return '你好呀～想逛哪个景点，直接告诉我名字就行。';
  }
  function helpReply(){
    return '我能帮你：① 跳到景点封面；② 直达具体点位；③ 打开 3D 全屏；④ 查看民俗、美食、足迹；⑤ 查景点简介、交通和看点；⑥ 去趣味小游戏；⑦ 查看你的闽都日记。直接说景点名或页面名就可以。';
  }
  function listReply(){
    return '八处胜迹：'+SITE_INDEX.map(function(s){return s.name;}).join('、')+'。输入名字我带你去。';
  }
  function progressReply(){
    if(typeof state==='undefined' || !state) return '进度数据暂时读不到。';
    var total=0, read=0, stamped=0;
    if(typeof SITES!=='undefined' && SITES.length){
      SITES.forEach(function(s){
        total+=s.points.length;
        var rp=state.readPoints[s.id]||{}; var n=0;
        for(var k in rp){ if(rp[k]) n++; }
        read+=n;
      });
      stamped=Object.keys(state.stamps||{}).length;
    }
    return '你已看 '+read+'/'+total+' 个点位，盖了 '+stamped+' 处印章，继续加油～';
  }
  function infoReply(site){
    var st=(typeof getSite==='function')?getSite(site.id):null;
    var s=st||site;
    var pts=s.points? s.points.map(function(p){return p.name;}).join('、') : '—';
    return [s.name+'｜'+(s.tag||''), '简介：'+s.desc, '交通：'+s.travel, '看点：'+pts].join('\n');
  }

  function clickNav(nav){
    var btns=document.querySelectorAll('[data-nav="'+nav+'"]');
    for(var i=0;i<btns.length;i++){ btns[i].click(); return true; }
    return false;
  }
  function navigateTo(name){
    if(typeof switchPage==='function'){ switchPage(name); }
    else clickNav(name);
  }

  /* 打开闽都日记（查看模式，不带 #write） */
  function openDiaryView(){
    var dm=document.getElementById('diaryModal'), df=document.getElementById('diaryFrame');
    if(!dm||!df) return;
    if(typeof stopNarration==='function') stopNarration();
    window.__loadDiaryFrame('');
    dm.classList.add('open'); dm.setAttribute('aria-hidden','false');
    document.body.classList.add('no-scroll','diary-open');
  }
  /* 联动主页面讲解音频：解锁音频后播放对应景点解说（主页面会自动压低背景乐） */
  function playNarration(sid){
    if(!sid) return;
    if(typeof unlockAudio==='function'){ try{unlockAudio();}catch(e){} }
    if(typeof toggleNarration==='function'){ try{toggleNarration(sid);}catch(e){} }
  }
  function jumpToSite(site){
    clickNav('sites');
    setTimeout(function(){
      var markers=document.querySelectorAll('.map-marker');
      var target=null;
      for(var i=0;i<markers.length;i++){
        var t=markers[i].querySelector('.tag');
        if(t && t.textContent===site.name){ target=markers[i]; break; }
      }
      if(!target) return;
      target.click();
      setTimeout(function(){
        var ent=document.getElementById('mpEnter');
        if(ent) ent.click();
      }, 380);
    }, 420);
  }
  function doNavigate(cmd){
    if(cmd.type==='page'){
      navigateTo(cmd.nav);
    } else if(cmd.type==='3d'){
      var siteObj=(typeof getSite==='function') ? getSite(cmd.site.id) : null;
      if(typeof open3D==='function' && siteObj){ open3D(siteObj); }
      else {
        if(typeof navTo==='function'){ navTo('cover',{siteId:cmd.site.id}); }
        else jumpToSite(cmd.site);
        setTimeout(function(){ var b=document.getElementById('cov3d'); if(b) b.click(); }, 450);
      }
    } else if(cmd.type==='site'){
      if(typeof navTo==='function') navTo('cover',{siteId:cmd.site.id});
      else jumpToSite(cmd.site);
      playNarration(cmd.site.id);
    } else if(cmd.type==='point'){
      if(typeof navTo==='function') navTo('point',{siteId:cmd.site.id,pointIndex:cmd.pointIndex});
      else jumpToSite(cmd.site);
      playNarration(cmd.site.id);
    }
  }

  function renderLog(){
    if(!logEl) return;
    logEl.innerHTML='';
    chatHistory.forEach(function(m){
      var d=document.createElement('div');
      d.className='ai-chat-msg '+(m.role==='user'?'me':'ai');
      d.textContent=m.content;
      logEl.appendChild(d);
    });
    logEl.scrollTop=logEl.scrollHeight;
  }
  function pushMsg(role, text){
    chatHistory.push({role:role, content:text});
    if(chatHistory.length>12) chatHistory=chatHistory.slice(-12);
    renderLog();
  }
  function renderSuggest(){
    if(!suggestEl) return;
    suggestEl.innerHTML='';
    SUGGEST.forEach(function(s){
      var b=document.createElement('button');
      b.type='button'; b.textContent=s;
      b.addEventListener('click', function(){
        inputEl.value=s;
        sendLocal();
      });
      suggestEl.appendChild(b);
    });
  }
    /* 本地离线导航：已移除前端明文 Token 与 API 直连 */
  function askAI(text){
    pushMsg('assistant','这个问题我暂时无法联网解答。可以点上面的建议，或直接输入景点名、民俗、美食、足迹等关键词，我来帮你跳转。');
    renderSuggest();
  }

  function sendLocal(){
    if(!inputEl) return;
    var text=inputEl.value.trim();
    if(!text) return;
    inputEl.value='';
    pushMsg('user', text);
    var cmd=classify(text);
    switch(cmd.type){
      case 'say':
        pushMsg('assistant', sayReply(cmd.say)); renderSuggest(); return;
      case 'help':
        pushMsg('assistant', helpReply()); renderSuggest(); return;
      case 'list':
        pushMsg('assistant', listReply()); renderSuggest(); return;
      case 'progress':
        pushMsg('assistant', progressReply()); renderSuggest(); return;
      case 'viewdiary':
        setTalking(true);
        setTimeout(function(){
          openDiaryView();
          pushMsg('assistant','好嘞，这就打开你的闽都日记～');
          setTalking(false); flashMood('happy',1500);
        }, 300);
        return;
      case 'info':
        /* 知识类问题交给智能体，让 AI 结合景点知识作答 */
        askAI(text); return;
      case 'opengame':
        setTalking(true);
        setTimeout(function(){
          if(typeof openMiniGame==='function') openMiniGame(cmd.key);
          else navigateTo('games');
          pushMsg('assistant','好嘞，这就打开「'+cmd.label+'」～');
          setTalking(false); flashMood('happy',1600);
        }, 300);
        return;
      case 'none':
        /* 本地无法识别的开放问题，交给智能体 */
        askAI(text); return;
      default: break;
    }
    var label=cmd.label || (cmd.point?cmd.point.name:cmd.site.name);
    setTalking(true);
    setTimeout(function(){
      doNavigate(cmd);
      pushMsg('assistant','好的，带你去「'+label+'」～');
      setTalking(false);
      flashMood('happy',1600);
    }, 350);
  }

  function renderPanel(){
    labelEl.textContent=PAGE_LABEL[currentPage]||'漫游助手';
    tipEl.textContent=TIPS[currentPage]||'';
    renderActions(); renderChips(); renderLog(); renderSuggest();
  }
  function onPage(name){
    currentPage=name; currentSite=detectSite();
    fab.classList.remove('wave'); void fab.offsetWidth; fab.classList.add('wave');
    if(!seenPages[name] && name!=='home'){
      seenPages[name]=1;
      showBubble(TIPS[name]);
      if(name==='cover'||name==='point') flashMood('talk',2200);
    }
    if(panel && !panel.hidden) renderPanel();
  }

  function setTalking(on){
    fab.classList.toggle('is-talking', !!on);
  }
  /* 一次性动作播完后自动撤掉类，回到一直循环的浮动，避免被定格在最后一帧 */
  fab.addEventListener('animationend', function(e){
    if(e.animationName==='buddyWave'){ fab.classList.remove('wave'); }
    else if(e.animationName==='buddyCelebrate'){
      fab.classList.remove('celebrate');
      if(!fab.classList.contains('is-talking')) setMood('default');
    }
    else if(e.animationName==='buddyGiggle'){ fab.classList.remove('giggle'); }
  });
  /* 每隔一段时间轻轻轻笑一下，避免一直机械摇摆 */
  setInterval(function(){
    if(dragging || !panel.hidden) return;
    fab.classList.remove('giggle'); void fab.offsetWidth; fab.classList.add('giggle');
  }, 9000);
  /* ===== 面板自由缩放：左下角拖拽手柄（右上角锚定） ===== */
  (function(){
    var st=document.createElement('style');
    st.id='aiBuddyResizeStyle';
    st.textContent=[
      '.ai-buddy-resizer{position:absolute;left:0;bottom:0;width:24px;height:24px;cursor:nesw-resize;z-index:6;touch-action:none;opacity:.55;background:linear-gradient(45deg,transparent 46%,var(--accent) 46%,var(--accent) 55%,transparent 55%,transparent 66%,var(--accent) 66%,var(--accent) 75%,transparent 75%,transparent 86%,var(--accent) 86%,var(--accent) 95%,transparent 95%);border-bottom-left-radius:22px;transition:opacity .2s;}',
      '.ai-buddy-resizer:hover{opacity:1;}',
      '.ai-buddy-panel.has-custom-size{display:flex;flex-direction:column;overflow:hidden;max-height:none;}',
      '.ai-buddy-panel[hidden]{display:none !important;}',
      '.ai-buddy-panel.has-custom-size .ai-buddy-body{flex:1 1 auto;min-height:0;overflow-y:auto;}',
      '.ai-buddy-panel.has-custom-size .ai-buddy-chat{flex:1 1 auto;min-height:0;}',
      '.ai-buddy-panel.has-custom-size .ai-chat-log{max-height:none;flex:1 1 auto;min-height:0;}',
      '.ai-buddy-panel.resizing{transition:none !important;user-select:none;-webkit-user-select:none;}'
    ].join('\n');
    document.head.appendChild(st);
  })();
  var RSZ_KEY='aiBuddySize';
  var rsz=document.createElement('div');
  rsz.className='ai-buddy-resizer';
  rsz.title='拖动调整面板大小（双击还原默认）';
  panel.appendChild(rsz);
  function saveRsz(){
    try{
      localStorage.setItem(RSZ_KEY, JSON.stringify({
        w:panel.offsetWidth, h:panel.offsetHeight,
        b:parseFloat(getComputedStyle(panel).bottom)||152
      }));
    }catch(e){}
  }
  function fixRszBounds(){
    var pr=panel.getBoundingClientRect();
    if(!pr.width||!pr.height) return;
    var dx=0, dy=0;
    if(pr.left<12) dx=12-pr.left;
    else if(pr.right>window.innerWidth-12) dx=window.innerWidth-12-pr.right;
    if(pr.top<12) dy=12-pr.top;
    else if(pr.bottom>window.innerHeight-12) dy=window.innerHeight-12-pr.bottom;
    if(dx){ panel.style.right=((parseFloat(getComputedStyle(panel).right)||0)-dx)+'px'; }
    if(dy){ panel.style.bottom=((parseFloat(getComputedStyle(panel).bottom)||152)-dy)+'px'; }
  }
  function restoreRsz(){
    var s=null;
    try{ s=JSON.parse(localStorage.getItem(RSZ_KEY)||'null'); }catch(e){}
    if(!s || !s.w || !s.h) return;
    panel.style.width=clamp(s.w,280,window.innerWidth-24)+'px';
    panel.style.height=clamp(s.h,220,window.innerHeight-24)+'px';
    panel.style.bottom=(s.b||152)+'px';
    panel.classList.add('has-custom-size');
    fixRszBounds();
  }
  var rszDrag=null;
  rsz.addEventListener('pointerdown', function(e){
    if(e.button!==undefined && e.button!==0) return;
    e.preventDefault(); e.stopPropagation();
    var cs=getComputedStyle(panel), pr=panel.getBoundingClientRect();
    rszDrag={
      x:e.clientX, y:e.clientY, w:pr.width, h:pr.height,
      b:parseFloat(cs.bottom)||152,
      maxW:Math.max(280, pr.right-12),
      maxH:Math.max(220, window.innerHeight-12-pr.top)
    };
    try{ rsz.setPointerCapture(e.pointerId); }catch(_){}
    panel.classList.add('has-custom-size','resizing');
  });
  rsz.addEventListener('pointermove', function(e){
    if(!rszDrag) return;
    e.preventDefault();
    var nw=clamp(rszDrag.w-(e.clientX-rszDrag.x), Math.min(280,rszDrag.maxW), rszDrag.maxW);
    var nh=clamp(rszDrag.h+(e.clientY-rszDrag.y), Math.min(220,rszDrag.maxH), rszDrag.maxH);
    panel.style.width=nw+'px';
    panel.style.height=nh+'px';
    panel.style.bottom=(rszDrag.b-(nh-rszDrag.h))+'px';
  });
  function endRsz(e){
    if(!rszDrag) return;
    rszDrag=null;
    panel.classList.remove('resizing');
    try{ if(rsz.releasePointerCapture) rsz.releasePointerCapture(e.pointerId); }catch(_){}
    saveRsz();
  }
  rsz.addEventListener('pointerup', endRsz);
  rsz.addEventListener('pointercancel', endRsz);
  rsz.addEventListener('dblclick', function(e){
    e.stopPropagation();
    panel.style.width=''; panel.style.height='';
    panel.style.right=''; panel.style.bottom='';
    panel.classList.remove('has-custom-size');
    try{ localStorage.removeItem(RSZ_KEY); }catch(_){}
  });
  window.addEventListener('resize', function(){
    if(panel && !panel.hidden && panel.classList.contains('has-custom-size')) fixRszBounds();
  });

  function closePanel(){
    if(panel && !panel.hidden){ panel.hidden=true; fab.setAttribute('aria-expanded','false'); }
  }
  function togglePanel(){
    if(panel && !panel.hidden){ closePanel(); return; }
    renderPanel();
    panel.hidden=false;
    fab.setAttribute('aria-expanded','true');
    restoreRsz();
    hideBubble();
    clearEntry();
  }
  fab.addEventListener('click', function(e){
    if(justDragged){ justDragged=false; e.stopPropagation(); return; }
    togglePanel();
  });
  fab.addEventListener('pointerdown', function(e){
    if(e.button!==undefined && e.button!==0) return;
    dragging=true; moved=false;
    wasDocked=root.classList.contains('edge-docked');
    dockSide=wasDocked ? (root.dataset.edge||'right') : null;
    var r=root.getBoundingClientRect();
    dragOX=e.clientX-r.left; dragOY=e.clientY-r.top;
    dragSX=e.clientX; dragSY=e.clientY;
    fab.classList.add('dragging');
    root.classList.add('is-dragging');
    clearEntry();
    try{ fab.setPointerCapture(e.pointerId); }catch(err){}
  });
  fab.addEventListener('pointermove', function(e){
    if(!dragging) return;
    var dx=e.clientX-dragSX, dy=e.clientY-dragSY;
    if(Math.abs(dx)+Math.abs(dy)>4){
      if(!moved){
        moved=true;
        if(wasDocked){
          var r=root.getBoundingClientRect();
          undockTo(r.left,r.top,false);
        }
      }
    }
    var w=root.offsetWidth, h=root.offsetHeight;
    var vw=window.innerWidth, vh=window.innerHeight;
    var left=clamp(e.clientX-dragOX, 0, Math.max(0,vw-w));
    var top=clamp(e.clientY-dragOY, 0, Math.max(0,vh-h));
    root.style.left=left+'px'; root.style.top=top+'px';
    root.style.right='auto'; root.style.bottom='auto';
  });
  function endDrag(){
    if(!dragging) return;
    dragging=false;
    fab.classList.remove('dragging');
    root.classList.remove('is-dragging');
    justDragged=moved;
    if(moved){
      maybeDock();
    }else if(wasDocked){
      popOut(dockSide||'right');
    }else{
      savePos();
    }
    wasDocked=false; dockSide=null;
  }
  fab.addEventListener('pointerup', endDrag);
  fab.addEventListener('pointercancel', endDrag);

  document.getElementById('aiBuddyClose').addEventListener('click', function(){
    panel.hidden=true; fab.setAttribute('aria-expanded','false');
  });
  document.addEventListener('pointerdown', function(e){
    if(panel && !panel.hidden && root && !root.contains(e.target)) closePanel();
  }, true);
  window.addEventListener('resize', function(){
    if(root.classList.contains('edge-docked')){
      dockTo(root.dataset.edge||'right', false);
    }else{
      var r=root.getBoundingClientRect();
      root.style.left=clamp(r.left,0,Math.max(0,window.innerWidth-root.offsetWidth))+'px';
      root.style.top=clamp(r.top,12,Math.max(12,window.innerHeight-root.offsetHeight-12))+'px';
    }
  });
  document.getElementById('aiBubbleClose').addEventListener('click', hideBubble);
  chipsEl.addEventListener('click', function(e){
    var c=e.target.closest('[data-chip]') || e.target.closest('button[data-v]');
    if(!c) return;
    answerEl.hidden=false;
    answerEl.textContent=c.getAttribute('data-v');
  });
  if(sendEl) sendEl.addEventListener('click', sendLocal);
  if(inputEl) inputEl.addEventListener('keydown', function(e){ if(e.key==='Enter') sendLocal(); });

  window.addEventListener('keydown', function(e){
    if(e.key==='Escape' && panel && !panel.hidden){ panel.hidden=true; fab.setAttribute('aria-expanded','false'); }
  });

  var obs=new MutationObserver(function(){
    var p=activePage();
    if(p!==currentPage) onPage(p);
  });
  obs.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});

  if(typeof toast==='function'){
    var __toast=toast;
    toast=function(msg){
      __toast(msg);
      if(msg && msg.indexOf('印章')>=0){
        fab.classList.remove('celebrate'); void fab.offsetWidth; fab.classList.add('celebrate');
        setMood('happy');
        showBubble('恭喜！这一站的印章已点亮，继续加油～');
      }
    };
  }

  setTimeout(function(){
    fab.classList.add('is-ready','is-entry');
    flashMood('talk',2200);
    showBubble('你好呀，我是小茉莉～输入想去的景点或页面，我可以帮你跳转过去。', true);
  }, 900);
  var entryTimer=setTimeout(function(){ fab.classList.remove('is-entry'); }, 9000);
  function clearEntry(){ fab.classList.remove('is-entry'); if(entryTimer) clearTimeout(entryTimer); }
})();

