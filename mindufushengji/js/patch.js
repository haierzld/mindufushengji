/* 点位页图片全宽 cover 铺满后，热点/收集品坐标跟随 cover 显示矩形重映射 */
(function(){
  var SEL = '[aria-label^="知识点："],[aria-label^="收集品："]';
  function layout(){
    var sc = document.querySelector('.point-scene'); if(!sc) return;
    var im = sc.querySelector('.scene-img');
    if(!im || !im.naturalWidth || !im.naturalHeight) return;
    var W = sc.clientWidth, H = sc.clientHeight;
    if(W < 50 || H < 50) return;
    var ratio = im.naturalWidth / im.naturalHeight;
    /* 始终全宽 cover，上下不留白 */
    im.style.objectFit = 'cover';
    var scale = Math.max(W / im.naturalWidth, H / im.naturalHeight);
    var dw = im.naturalWidth * scale, dh = im.naturalHeight * scale;
    var cx = (W - dw) / 2, cy = (H - dh) / 2;
    var els = sc.querySelectorAll(SEL);
    for(var i = 0; i < els.length; i++){
      var el = els[i];
      if(el.dataset.fx === undefined){
        var cs = getComputedStyle(el);
        var fx = (parseFloat(cs.left) - 0.36 * W) / (H * ratio);
        var fy = parseFloat(cs.top) / H;
        fx = Math.max(0, Math.min(1, fx));
        fy = Math.max(0, Math.min(1, fy));
        el.dataset.fx = fx; el.dataset.fy = fy;
      }
      el.style.left = (cx + parseFloat(el.dataset.fx) * dw) + 'px';
      el.style.top = (cy + parseFloat(el.dataset.fy) * dh) + 'px';
    }
  }
  document.addEventListener('load', function(e){
    if(e.target && e.target.classList && e.target.classList.contains('scene-img')) setTimeout(layout, 30);
  }, true);
  window.addEventListener('resize', function(){ setTimeout(layout, 50); });
  if(window.MutationObserver){
    new MutationObserver(function(){ setTimeout(layout, 60); })
      .observe(document.body, {childList:true, subtree:true});
  }
})();
