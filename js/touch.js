'use strict';
/*
 * 모바일 터치 조작 — 터치 기기에서만 화면에 버튼을 표시합니다.
 * 여러 손가락을 동시에 쓸 수 있고, 손가락을 미끄러뜨려 다른 버튼으로 옮길 수도 있습니다.
 */
const IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

(() => {
  if (!IS_TOUCH) return;

  const HOLD = ['left', 'right', 'jump', 'run'];   // 누르고 있는 동안 유지되는 동작
  const TAP = ['pause', 'mute'];                    // 누르는 순간 한 번만

  const ui = document.createElement('div');
  ui.id = 'touch';
  ui.innerHTML = `
    <div class="pad left">
      <div class="btn" data-act="left">◀</div>
      <div class="btn" data-act="right">▶</div>
    </div>
    <div class="pad right">
      <div class="btn small" data-act="run">달리기</div>
      <div class="btn big" data-act="jump">점프</div>
    </div>
    <div class="sys">
      <div class="btn tiny" data-act="pause">❚❚</div>
      <div class="btn tiny" data-act="mute">♪</div>
    </div>`;
  document.body.appendChild(ui);

  const style = document.createElement('style');
  style.textContent = `
    #touch { position: fixed; inset: 0; pointer-events: none; user-select: none; -webkit-user-select: none; }
    #touch .pad { position: absolute; bottom: calc(14px + env(safe-area-inset-bottom)); display: flex; gap: 14px; align-items: flex-end; }
    #touch .pad.left { left: calc(14px + env(safe-area-inset-left)); }
    #touch .pad.right { right: calc(14px + env(safe-area-inset-right)); }
    #touch .sys { position: absolute; bottom: calc(10px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); display: flex; gap: 10px; }
    #touch .btn {
      pointer-events: auto; width: 68px; height: 68px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      background: rgba(255,255,255,0.16); border: 2px solid rgba(255,255,255,0.45);
      color: rgba(255,255,255,0.9); font: bold 20px "Malgun Gothic", sans-serif;
      -webkit-tap-highlight-color: transparent; touch-action: none;
    }
    #touch .btn.big { width: 82px; height: 82px; font-size: 17px; background: rgba(255,204,77,0.28); border-color: rgba(255,204,77,0.7); }
    #touch .btn.small { width: 58px; height: 58px; font-size: 13px; margin-bottom: 30px; }
    #touch .btn.tiny { width: 34px; height: 34px; font-size: 13px; background: rgba(0,0,0,0.3); }
    #touch .btn.on { background: rgba(255,255,255,0.45); }
  `;
  document.head.appendChild(style);

  const buttons = [...ui.querySelectorAll('[data-act]')];
  let prevActive = new Set();

  function actionsFromTouches(list) {
    const set = new Set();
    for (const t of list) {
      const el = document.elementFromPoint(t.clientX, t.clientY);
      const btn = el && el.closest && el.closest('[data-act]');
      if (btn) set.add(btn.dataset.act);
    }
    return set;
  }

  function sync(e) {
    e.preventDefault();
    Sound.unlock();
    const active = actionsFromTouches(e.touches);
    for (const a of HOLD) {
      const on = active.has(a);
      if (on && !keys[a]) pressed.add(a);
      if (on !== prevActive.has(a)) keys[a] = on;   // 키보드 입력과 섞여도 엉키지 않게
    }
    for (const a of TAP) if (active.has(a) && !prevActive.has(a)) pressed.add(a);
    // 버튼이 아닌 곳을 터치하면 '시작' (타이틀, 게임오버 화면용)
    if (e.type === 'touchstart') {
      const fresh = actionsFromTouches(e.changedTouches);
      if (fresh.size === 0) pressed.add('start');
    }
    buttons.forEach(b => b.classList.toggle('on', active.has(b.dataset.act)));
    prevActive = active;
  }

  for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    document.addEventListener(ev, sync, { passive: false });
  }
})();
