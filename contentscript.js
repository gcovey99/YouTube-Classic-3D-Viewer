(() => {
  const SHIFT_LEFT = -6.5; // red layer left
  const SHIFT_RIGHT = 6.5; // cyan layer right
  const RED_OPACITY = 1;  
  const CYAN_OPACITY = 1;  
  const FILTERS = "grayscale(0) contrast(1.11) brightness(1.07) saturate(1)";

  let canvas, ctx, btn, mo, roPlayer, roVideo, playerEl;
  let rafId = null, rVFCbound = null, rVFCActive = false;
  let active = false;
  let lastVideoEl = null;

  // offscreen colorized frames
  const offRed = document.createElement("canvas");
  const oRedCtx = offRed.getContext("2d");
  const offCyn = document.createElement("canvas");
  const oCynCtx = offCyn.getContext("2d");

  init();

  function init() {
    mo = new MutationObserver(() => (isWatch() ? attach() : detach()));
    mo.observe(document.documentElement, { childList: true, subtree: true });
    if (isWatch()) attach();

    addEventListener("resize", position, { passive: true });
    addEventListener("scroll", position, { passive: true });
    addEventListener("fullscreenchange", position, { passive: true });
    addEventListener("webkitfullscreenchange", position, { passive: true });
    document.addEventListener("visibilitychange", () => { 
      if (document.hidden) stop(); else start(); 
    });

    // keyboard shortcut that toggles view pressing z
    document.addEventListener("keydown", (e) => {
      if (e.key === "z" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        toggle();
      }
    });
  }

  function isWatch() {
    return /(^|\/)watch(\?|$)/.test(location.pathname) || /youtu\.be/.test(location.host);
  }

  function video() {
    return (
      document.querySelector("video.html5-main-video") ||
      document.querySelector(".html5-video-player video") ||
      document.querySelector("ytd-player video") ||
      document.querySelector("video")
    );
  }

  function getPlayerEl() {
    return (
      document.querySelector(".html5-video-player") ||
      document.querySelector("#movie_player") ||
      document.querySelector("ytd-player")
    );
  }

  function attach() {
    const v = video();
    playerEl = getPlayerEl();
    if (!v || !playerEl) return;

    // Create/insert canvas inside player
    if (!canvas || !canvas.isConnected || canvas.parentElement !== playerEl) {
      if (canvas?.isConnected) canvas.remove();
      canvas = document.createElement("canvas");
      Object.assign(canvas.style, {
        position: "absolute",
        left: "0", top: "0",
        width: "0", height: "0",
        pointerEvents: "none",
        zIndex: "35",
        display: "block"
      });
      playerEl.appendChild(canvas);
      ctx = canvas.getContext("2d", { alpha: true });
    }

    if (!btn || !btn.isConnected) {
      btn = document.createElement("button");
      btn.textContent = "3D View: OFF";
      Object.assign(btn.style, {
        position: "fixed",
        right: "15%",
        top: "12px",
        zIndex: "2147483648",
        background: "linear-gradient(to right, #FF0000, #00FFFF)",
        color: "#fff",
        font: "13px/1 system-ui, sans-serif",
        border: "none",
        borderRadius: "999px",
        padding: "10px 14px",
        cursor: "pointer",
        boxShadow: "0 4px 14px rgba(0,0,0,.35)",
        transition: "transform 0.2s ease, box-shadow 0.2s ease",
      });
      btn.onmouseover = () => {
        btn.style.transform = "scale(1.08)";
        btn.style.boxShadow = "0 6px 18px rgba(0,0,0,.45)";
      };
      btn.onmouseout = () => {
        btn.style.transform = "scale(1)";
        btn.style.boxShadow = "0 4px 14px rgba(0,0,0,.35)";
      };
      btn.onclick = toggle;
      document.documentElement.appendChild(btn);
    }

    // Both the player and the video for size/letterbox changes
    roPlayer?.disconnect();
    roVideo?.disconnect();
    roPlayer = new ResizeObserver(position);
    roVideo  = new ResizeObserver(position);
    roPlayer.observe(playerEl);
    roVideo.observe(v);

    if (lastVideoEl !== v) {
      if (lastVideoEl) {
        lastVideoEl.removeEventListener("play", onPlay);
        lastVideoEl.removeEventListener("pause", onPause);
      }
      v.addEventListener("play", onPlay);
      v.addEventListener("pause", onPause);
      lastVideoEl = v;
    }

    position();
    start();
  }

  function detach() {
    stop();
    roPlayer?.disconnect();
    roVideo?.disconnect();
    if (lastVideoEl) {
      lastVideoEl.removeEventListener("play", onPlay);
      lastVideoEl.removeEventListener("pause", onPause);
      lastVideoEl = null;
    }
    if (canvas?.isConnected) canvas.remove();
    if (btn?.isConnected) btn.remove();
    canvas = ctx = btn = playerEl = null;
  }

  function onPlay()  { start(); }
  function onPause() { stop();  }

  // position the canvas
  function position() {
    const v = video();
    if (!v || !canvas || !playerEl) return;

    const vr = v.getBoundingClientRect();
    const pr = playerEl.getBoundingClientRect();

    // canvas CSS size/offset
    const left  = Math.round(vr.left - pr.left);
    const top   = Math.round(vr.top  - pr.top);
    const width = Math.round(vr.width);
    const height= Math.round(vr.height);

    Object.assign(canvas.style, {
      left:  left + "px",
      top:   top + "px",
      width: width + "px",
      height:height + "px"
    });

    // Backing store size
    const dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));
    const w = Math.max(1, Math.floor(width  * dpr));
    const h = Math.max(1, Math.floor(height * dpr));

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;  canvas.height = h;
      offRed.width = w;  offRed.height = h;
      offCyn.width = w;  offCyn.height = h;

      // Draw using CSS pixels via transform
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      oRedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      oCynCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function start() {
    if (!active || document.hidden) return;
    const v = video();
    if (!v) return;

    // Prefer requestVideoFrameCallback
    if (typeof v.requestVideoFrameCallback === "function") {
      rVFCActive = true;
      if (!rVFCbound) {
        rVFCbound = () => {
          drawFrame();
          if (
            rVFCActive &&
            active &&
            !document.hidden &&
            !v.paused &&
            typeof v.requestVideoFrameCallback === "function" &&
            typeof rVFCbound === "function"
          ) {
            v.requestVideoFrameCallback(rVFCbound);
          }
        };
      }
      v.requestVideoFrameCallback(rVFCbound);
      return;
    }

    if (rafId) return;
    const loop = () => {
      drawFrame();
      if (active && !document.hidden && !(video()?.paused)) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    rVFCActive = false;
  }

  function drawFrame() {
    const v = video();
    if (!active || !ctx || !v || v.readyState < 2) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const dpr = Math.max(1, Math.floor(window.devicePixelRatio || 1));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Red base image
    oRedCtx.filter = FILTERS;
    oRedCtx.globalCompositeOperation = "source-over";
    oRedCtx.clearRect(0, 0, w, h);
    oRedCtx.drawImage(v, 0, 0, w, h);
    oRedCtx.filter = "none";
    oRedCtx.globalCompositeOperation = "multiply";
    oRedCtx.fillStyle = "#FF0000";
    oRedCtx.fillRect(0, 0, w, h);
    oRedCtx.globalCompositeOperation = "destination-in";
    oRedCtx.drawImage(v, 0, 0, w, h);

    // Cyan duplicate layer
    oCynCtx.filter = FILTERS;
    oCynCtx.globalCompositeOperation = "source-over";
    oCynCtx.clearRect(0, 0, w, h);
    oCynCtx.drawImage(v, 0, 0, w, h);
    oCynCtx.filter = "none";
    oCynCtx.globalCompositeOperation = "multiply";
    oCynCtx.fillStyle = "#00FFFF";
    oCynCtx.fillRect(0, 0, w, h);
    oCynCtx.globalCompositeOperation = "destination-in";
    oCynCtx.drawImage(v, 0, 0, w, h);

    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = RED_OPACITY;
    ctx.drawImage(offRed, SHIFT_LEFT, 0, w, h);

    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = CYAN_OPACITY;
    ctx.drawImage(offCyn, SHIFT_RIGHT, 0, w, h);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function toggle() {
    active = !active;
    if (!canvas) return;
    canvas.style.display = active ? "block" : "none";
    if (btn) btn.textContent = active ? "3D View: ON" : "3D View: OFF";
    if (active) start(); else stop();
  }
})();
