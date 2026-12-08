/* 星空画布：首页与攻略页共用。只动 canvas，不阻塞滚动。 */
(function () {
  'use strict';
  function initStarfield(canvas) {
    if (!canvas || !canvas.getContext) return;
    var context = canvas.getContext('2d');
    if (!context) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var width = 0;
    var height = 0;
    var stars = [];
    var raf = 0;
    var running = false;

    function createStars() {
      var count = Math.round(Math.min(190, Math.max(60, (width * height) / 14000)));
      stars = [];
      for (var i = 0; i < count; i += 1) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: Math.random() * 1.25 + 0.3,
          phase: Math.random() * Math.PI * 2,
          speed: 0.25 + Math.random() * 0.5,
          warm: Math.random() > 0.78
        });
      }
    }

    function draw(time) {
      context.clearRect(0, 0, width, height);
      for (var i = 0; i < stars.length; i += 1) {
        var star = stars[i];
        var pulse = reduced ? 0.7 : 0.5 + 0.5 * Math.sin((time / 1000) * star.speed + star.phase);
        var alpha = 0.16 + pulse * 0.62;
        context.beginPath();
        context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        context.fillStyle = star.warm
          ? 'rgba(232,184,109,' + alpha.toFixed(3) + ')'
          : 'rgba(245,241,230,' + alpha.toFixed(3) + ')';
        context.fill();
      }
    }

    function loop(time) {
      draw(time);
      raf = window.requestAnimationFrame(loop);
    }
    function start() {
      if (running) return;
      running = true;
      if (reduced) { draw(0); return; }
      raf = window.requestAnimationFrame(loop);
    }
    function stop() {
      running = false;
      window.cancelAnimationFrame(raf);
    }
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
      draw(0);
    }

    resize();
    start();
    window.addEventListener('resize', function () {
      resize();
      if (reduced) draw(0);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop();
      else start();
    });
  }

  window.initWinkStarfield = initStarfield;
})();
