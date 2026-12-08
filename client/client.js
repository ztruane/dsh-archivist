window.__ModuleLoader__.load({
  id: "dsh-archivist",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const CSS = `
.mem-host,.mem-host *{box-sizing:border-box}
.mem-host{height:100%;min-height:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.mem-host--settings{padding-top:0}
.mem-studio{
  --mem-canvas:var(--dsw-alias-bg-base,#fff);
  --mem-surface:var(--dsw-alias-bg-layer-1,#fff);
  --mem-ink:var(--dsw-alias-label-primary,#15171b);
  --mem-ink-2:var(--dsw-alias-label-secondary,#4c525c);
  --mem-ink-3:var(--dsw-alias-label-tertiary,#7b828d);
  --mem-line:var(--dsw-alias-border-l2,rgba(15,17,21,.12));
  --mem-line-soft:var(--dsw-alias-border-l1,rgba(15,17,21,.06));
  --mem-teal:#2b6a60;--mem-teal-strong:#174a42;--mem-teal-wash:#eaf3f0;
  --mem-brass:#8c6428;--mem-brass-wash:#f8f1e2;
  --mem-danger:var(--dsw-alias-state-error-primary,#b42318);--mem-danger-wash:#fdf0ee;
  --mem-shadow:0 1px 0 rgba(18,20,24,.03),0 18px 38px -32px rgba(18,20,24,.42);
  --mem-serif:"Iowan Old Style","Palatino Linotype","Songti SC","STSong","Noto Serif SC",Georgia,serif;
  --mem-sans:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif);
  --mem-mono:var(--dsw-font-markdown-code,"SFMono-Regular","JetBrains Mono",Consolas,monospace);
  position:relative;height:100%;min-height:0;overflow:hidden;color:var(--mem-ink);
  font-family:var(--mem-sans);font-size:14px;line-height:1.55;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
  background:var(--mem-canvas);
  container-type:inline-size;container-name:mem-studio;
}
body[data-ds-dark-theme] .mem-studio{
  --mem-surface:var(--dsw-alias-bg-layer-1,#15171b);
  --mem-ink:var(--dsw-alias-label-primary,#f2f4f7);
  --mem-ink-2:var(--dsw-alias-label-secondary,#b6bcc6);
  --mem-ink-3:var(--dsw-alias-label-tertiary,#868d98);
  --mem-line:var(--dsw-alias-border-l2,rgba(255,255,255,.13));
  --mem-line-soft:var(--dsw-alias-border-l1,rgba(255,255,255,.07));
  --mem-teal:#8ed4c7;--mem-teal-strong:#c1eee6;--mem-teal-wash:rgba(142,212,199,.11);
  --mem-brass:#dcb977;--mem-brass-wash:rgba(220,185,119,.11);
  --mem-danger:#ff9f94;--mem-danger-wash:rgba(255,159,148,.1);
  --mem-shadow:0 1px 0 rgba(255,255,255,.03),0 22px 44px -34px #000;
}
.mem-studio ::selection{background:var(--mem-teal);color:var(--mem-canvas)}
.mem-studio :focus-visible{outline:2px solid var(--mem-teal);outline-offset:2px}
.mem-shell{height:100%;overflow-y:auto;overflow-x:hidden;background:
  radial-gradient(900px 400px at 94% -10%,var(--mem-teal-wash),transparent 64%),
  radial-gradient(700px 320px at -6% 4%,var(--mem-brass-wash),transparent 58%),
  var(--mem-canvas)}
.mem-shell::-webkit-scrollbar{width:11px;height:11px}
.mem-shell::-webkit-scrollbar-thumb{background:var(--mem-line);border-radius:99px;border:3px solid transparent;background-clip:padding-box}
.mem-shell::-webkit-scrollbar-track{background:transparent}

/* ---------------------------------------------------------------- chrome */
.mem-top{position:sticky;top:0;z-index:20;border-bottom:1px solid var(--mem-line-soft);
  background:color-mix(in srgb,var(--mem-canvas) 86%,transparent);backdrop-filter:blur(20px) saturate(1.25)}
.mem-top-in{max-width:1180px;margin:0 auto;padding:14px 32px 0}
.mem-identity{display:flex;align-items:center;gap:14px;min-width:0}
.mem-mark{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;flex:none;color:var(--mem-teal-strong);
  background:linear-gradient(150deg,var(--mem-teal-wash),transparent 78%),var(--mem-surface);
  border:1px solid var(--mem-line);box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}
body[data-ds-dark-theme] .mem-mark{box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
.mem-wordmark{display:flex;flex-direction:column;line-height:1.15;min-width:0}
.mem-wordmark b{font-family:var(--mem-serif);font-size:17px;font-weight:600;letter-spacing:-.015em;white-space:nowrap}
.mem-wordmark span{font-family:var(--mem-mono);font-size:9px;letter-spacing:.17em;color:var(--mem-ink-3);text-transform:uppercase;margin-top:3px}
.mem-top-spacer{flex:1}
.mem-top-tools{display:flex;align-items:center;gap:8px;min-width:0}
.mem-ws{position:relative;display:flex;align-items:center;gap:6px;height:32px;padding:0 9px 0 10px;border:1px solid var(--mem-line);
  border-radius:9px;background:var(--mem-surface);color:var(--mem-ink-2);font-size:12px;max-width:220px}
.mem-ws select{appearance:none;border:0;background:transparent;color:inherit;font:inherit;padding-right:15px;max-width:180px;
  text-overflow:ellipsis;cursor:pointer;outline:none}
.mem-ws svg{position:absolute;right:8px;pointer-events:none;color:var(--mem-ink-3)}
.mem-search{position:relative;display:flex;align-items:center;height:34px;min-width:200px;max-width:320px;flex:1;
  border:1px solid var(--mem-line);border-radius:10px;background:var(--mem-surface);transition:border-color .16s,box-shadow .16s}
.mem-search:focus-within{border-color:var(--mem-teal);box-shadow:0 0 0 3px var(--mem-teal-wash)}
.mem-search>svg{position:absolute;left:10px;color:var(--mem-ink-3);pointer-events:none}
.mem-search input{width:100%;height:100%;border:0;background:transparent;color:var(--mem-ink);font:inherit;font-size:12.5px;
  padding:0 34px 0 32px;outline:none}
.mem-search input::placeholder{color:var(--mem-ink-3)}
.mem-search kbd{position:absolute;right:7px;font-family:var(--mem-mono);font-size:10px;color:var(--mem-ink-3);
  border:1px solid var(--mem-line);border-radius:5px;padding:1px 5px;background:var(--mem-canvas)}
.mem-iconbtn{width:32px;height:32px;flex:none;display:grid;place-items:center;border:1px solid transparent;border-radius:9px;
  background:transparent;color:var(--mem-ink-2);cursor:pointer;transition:background .16s,color .16s,border-color .16s,transform .16s}
.mem-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(15,17,21,.06));color:var(--mem-ink)}
.mem-iconbtn:active{transform:scale(.96)}
.mem-iconbtn[disabled]{opacity:.45;cursor:default}
.mem-iconbtn--line{border-color:var(--mem-line);background:var(--mem-surface)}
.mem-tabs{display:flex;align-items:flex-end;gap:2px;margin-top:12px;overflow-x:auto;scrollbar-width:none}
.mem-tabs::-webkit-scrollbar{display:none}
.mem-tab{position:relative;display:flex;align-items:center;gap:7px;height:38px;padding:0 13px;border:0;background:transparent;
  color:var(--mem-ink-2);font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;transition:color .16s}
.mem-tab:hover{color:var(--mem-ink)}
.mem-tab[aria-selected=true]{color:var(--mem-ink);font-weight:600}
.mem-tab::after{content:"";position:absolute;left:11px;right:11px;bottom:-1px;height:2px;border-radius:2px 2px 0 0;
  background:var(--mem-teal);transform:scaleX(0);transform-origin:50%;transition:transform .22s cubic-bezier(.2,.7,.2,1)}
.mem-tab[aria-selected=true]::after{transform:scaleX(1)}
.mem-tab-n{font-family:var(--mem-mono);font-size:9.5px;line-height:1;color:var(--mem-ink-3);background:var(--mem-line-soft);
  border-radius:99px;padding:3px 5px;min-width:16px;text-align:center}
.mem-tab[aria-selected=true] .mem-tab-n{color:var(--mem-teal-strong);background:var(--mem-teal-wash)}

/* ---------------------------------------------------------------- page */
.mem-page{max-width:1180px;margin:0 auto;padding:30px 32px 72px}
.mem-kicker{display:flex;align-items:center;gap:8px;font-family:var(--mem-mono);font-size:9.5px;letter-spacing:.17em;
  text-transform:uppercase;color:var(--mem-ink-3)}
.mem-kicker::before{content:"";width:18px;height:1px;background:var(--mem-teal);flex:none}
.mem-display{font-family:var(--mem-serif);font-weight:550;letter-spacing:-.027em;line-height:1.1;margin:0}
.mem-hero{display:grid;grid-template-columns:minmax(0,1.04fr) minmax(360px,.96fr);gap:26px;align-items:stretch;margin-bottom:26px}
.mem-hero-copy{padding:22px 4px 10px 0;display:flex;flex-direction:column;justify-content:center;animation:mem-rise .5s cubic-bezier(.2,.7,.2,1) both}
.mem-hero-copy h1{font-size:clamp(34px,4.3vw,52px);margin:16px 0 14px;max-width:14ch}
.mem-hero-copy h1 em{font-style:normal;color:var(--mem-teal-strong);position:relative;white-space:nowrap}
.mem-hero-copy p{color:var(--mem-ink-2);font-size:13.5px;line-height:1.75;max-width:47ch;margin:0 0 22px}
.mem-hero-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.mem-hero-foot{display:flex;align-items:center;gap:14px;margin-top:24px;padding-top:14px;border-top:1px solid var(--mem-line-soft);
  font-size:11px;color:var(--mem-ink-3);flex-wrap:wrap}
.mem-hero-foot b{color:var(--mem-ink-2);font-weight:600}
.mem-sky-card{border:1px solid var(--mem-line);border-radius:18px;background:var(--mem-surface);box-shadow:var(--mem-shadow);
  padding:17px 18px 13px;display:flex;flex-direction:column;min-height:318px;animation:mem-rise .58s .05s cubic-bezier(.2,.7,.2,1) both}
.mem-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.mem-card-head h2{font-family:var(--mem-serif);font-size:17px;font-weight:600;letter-spacing:-.01em;margin:2px 0 0}
.mem-legend{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:10px;color:var(--mem-ink-3)}
.mem-legend span{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.mem-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.mem-dot--hot{background:var(--mem-teal)}
.mem-dot--warm{background:var(--mem-brass)}
.mem-dot--cold{background:var(--mem-ink-3);opacity:.5}
.mem-dot--pin{background:transparent;border:1.5px solid var(--mem-ink-2)}
.mem-sky{position:relative;flex:1;min-height:220px;margin:6px -4px 0}
.mem-sky svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.mem-star{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;padding:0;border:0;border-radius:50%;background:transparent;
  cursor:pointer;z-index:2;display:grid;place-items:center;animation:mem-star-in .5s var(--delay,0ms) cubic-bezier(.2,.7,.2,1) both}
.mem-star i{display:block;width:var(--size,7px);height:var(--size,7px);border-radius:50%;background:var(--mem-ink-3);opacity:.55;
  box-shadow:0 0 0 3px transparent;transition:transform .16s,box-shadow .16s,opacity .16s}
.mem-star--hot i{background:var(--mem-teal);opacity:1}
.mem-star--warm i{background:var(--mem-brass);opacity:.85}
.mem-star--pin i{background:var(--mem-canvas);border:1.5px solid var(--mem-teal);opacity:1;box-shadow:0 0 0 3px var(--mem-teal-wash)}
.mem-star:hover i,.mem-star:focus-visible i{transform:scale(1.55);box-shadow:0 0 0 4px var(--mem-teal-wash);opacity:1}
.mem-star-label{position:absolute;left:50%;bottom:19px;transform:translate(-50%,4px);pointer-events:none;opacity:0;
  max-width:170px;padding:4px 7px;border-radius:6px;background:var(--dsw-alias-tooltip-bg,#20242a);color:#fff;
  font-size:10px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 16px -8px rgba(0,0,0,.5);
  transition:opacity .14s,transform .14s;z-index:5}
.mem-star:hover .mem-star-label,.mem-star:focus-visible .mem-star-label{opacity:1;transform:translate(-50%,0)}
.mem-sky-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:9px;border-top:1px solid var(--mem-line-soft);
  font-family:var(--mem-mono);font-size:9px;letter-spacing:.04em;color:var(--mem-ink-3)}
.mem-sky-foot b{font-weight:500;color:var(--mem-ink-2)}
.mem-sky-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:20px;color:var(--mem-ink-3);font-size:11.5px;line-height:1.8}

/* ---------------------------------------------------------------- stats */
.mem-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:30px}
.mem-stat{position:relative;border:1px solid var(--mem-line-soft);border-radius:14px;background:var(--mem-surface);padding:14px 15px 13px;
  overflow:hidden;animation:mem-rise .5s var(--delay,0ms) cubic-bezier(.2,.7,.2,1) both;transition:border-color .16s,transform .16s}
.mem-stat:hover{border-color:var(--mem-line);transform:translateY(-1px)}
.mem-stat::after{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,var(--mem-teal),transparent 72%);opacity:.55}
.mem-stat-k{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--mem-ink-3)}
.mem-stat-k code{font-family:var(--mem-mono);font-size:9px;letter-spacing:.1em;opacity:.7}
.mem-stat-v{display:flex;align-items:baseline;gap:7px;margin:8px 0 2px}
.mem-stat-v b{font-family:var(--mem-serif);font-size:32px;font-weight:550;letter-spacing:-.03em;line-height:1}
.mem-stat-v span{font-size:10.5px;color:var(--mem-ink-3)}
.mem-stat p{margin:4px 0 0;font-size:11px;color:var(--mem-ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mem-mini{display:flex;height:3px;border-radius:99px;overflow:hidden;background:var(--mem-line-soft);margin-top:11px}
.mem-mini i{display:block;height:100%}
.mem-mini i:nth-child(1){background:var(--mem-teal)}
.mem-mini i:nth-child(2){background:var(--mem-brass)}
.mem-mini i:nth-child(3){background:var(--mem-ink-3);opacity:.35}

/* ---------------------------------------------------------------- layout */
.mem-cols{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(300px,.8fr);gap:22px;align-items:start}
.mem-section{min-width:0}
.mem-section-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:0 0 13px}
.mem-section-head h2{font-family:var(--mem-serif);font-size:22px;font-weight:550;letter-spacing:-.02em;margin:3px 0 0}
.mem-section-head p{margin:5px 0 0;font-size:11.5px;color:var(--mem-ink-3)}
.mem-section-head .mem-link{flex:none}
.mem-link{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:0;color:var(--mem-teal-strong);
  font:inherit;font-size:11.5px;cursor:pointer;border-bottom:1px solid transparent;transition:border-color .16s}
.mem-link:hover{border-color:currentColor}

/* ---------------------------------------------------------------- buttons */
.mem-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;
  border:1px solid var(--mem-line);background:var(--mem-surface);color:var(--mem-ink);font:inherit;font-size:12px;font-weight:500;
  cursor:pointer;white-space:nowrap;transition:background .16s,border-color .16s,color .16s,transform .16s,box-shadow .16s}
.mem-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(15,17,21,.05));border-color:var(--mem-ink-3);transform:translateY(-1px)}
.mem-btn:active{transform:translateY(0)}
.mem-btn[disabled]{opacity:.45;cursor:default;transform:none}
.mem-btn--primary{background:var(--mem-teal-strong);border-color:var(--mem-teal-strong);color:var(--mem-canvas);box-shadow:0 8px 20px -14px var(--mem-teal-strong)}
.mem-btn--primary:hover{background:var(--mem-teal);border-color:var(--mem-teal);color:var(--mem-canvas)}
body[data-ds-dark-theme] .mem-btn--primary{background:var(--mem-teal);border-color:var(--mem-teal);color:#0b1714}
body[data-ds-dark-theme] .mem-btn--primary:hover{background:var(--mem-teal-strong);border-color:var(--mem-teal-strong)}
.mem-btn--ghost{background:transparent;border-color:transparent;color:var(--mem-ink-2)}
.mem-btn--ghost:hover{background:var(--mem-teal-wash);border-color:transparent;color:var(--mem-ink)}
.mem-btn--danger{color:var(--mem-danger);border-color:var(--mem-line)}
.mem-btn--danger:hover{background:var(--mem-danger-wash);border-color:var(--mem-danger)}
.mem-btn--sm{height:27px;padding:0 9px;font-size:11px;border-radius:7px}
.mem-btn svg{flex:none}

/* ---------------------------------------------------------------- memory rows */
.mem-list{display:flex;flex-direction:column;gap:8px}
.mem-memory{display:grid;grid-template-columns:minmax(0,1fr) 106px;gap:16px;align-items:start;padding:14px 15px;border:1px solid var(--mem-line-soft);
  border-radius:12px;background:var(--mem-surface);cursor:pointer;transition:border-color .16s,box-shadow .16s,transform .16s}
.mem-memory:hover{border-color:var(--mem-line);box-shadow:var(--mem-shadow);transform:translateY(-1px)}
.mem-memory-main{min-width:0}
.mem-memory-top{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:4px}
.mem-memory h3{font-size:13.5px;font-weight:600;line-height:1.4;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.mem-memory p{margin:3px 0 0;font-size:11.5px;line-height:1.65;color:var(--mem-ink-2);display:-webkit-box;-webkit-line-clamp:2;
  -webkit-box-orient:vertical;overflow:hidden}
.mem-memory-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px}
.mem-date{font-family:var(--mem-mono);font-size:9.5px;letter-spacing:.02em;color:var(--mem-ink-3)}
.mem-meter{width:100%;height:4px;border-radius:99px;background:var(--mem-line-soft);overflow:hidden}
.mem-meter i{display:block;height:100%;border-radius:inherit;background:var(--mem-teal);transition:width .4s cubic-bezier(.2,.7,.2,1)}
.mem-meter--warm i{background:var(--mem-brass)}
.mem-meter--cold i{background:var(--mem-ink-3);opacity:.45}
.mem-strength{display:flex;align-items:center;gap:6px;width:100%;font-family:var(--mem-mono);font-size:9px;color:var(--mem-ink-3)}
.mem-strength .mem-meter{flex:1}
.mem-chips{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:7px}
.mem-chip{display:inline-flex;align-items:center;gap:4px;max-width:180px;height:19px;padding:0 6px;border-radius:5px;
  background:var(--mem-line-soft);color:var(--mem-ink-3);font-size:9.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mem-chip--teal{background:var(--mem-teal-wash);color:var(--mem-teal-strong)}
.mem-chip--brass{background:var(--mem-brass-wash);color:var(--mem-brass)}
.mem-chip--danger{background:var(--mem-danger-wash);color:var(--mem-danger)}
.mem-chip--mono{font-family:var(--mem-mono);letter-spacing:.03em}
.mem-tier{display:inline-flex;align-items:center;gap:4px;font-family:var(--mem-mono);font-size:8.5px;letter-spacing:.1em;
  text-transform:uppercase;color:var(--mem-ink-3);white-space:nowrap}
.mem-tier::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.75}
.mem-tier--hot{color:var(--mem-teal)}
.mem-tier--warm{color:var(--mem-brass)}
.mem-tier--cold{color:var(--mem-ink-3)}
.mem-tier--pin{color:var(--mem-ink-2)}

/* ---------------------------------------------------------------- rail cards */
.mem-rail{display:flex;flex-direction:column;gap:14px;position:sticky;top:88px}
.mem-panel{border:1px solid var(--mem-line-soft);border-radius:14px;background:var(--mem-surface);padding:15px 16px}
.mem-panel--wash{background:linear-gradient(160deg,var(--mem-teal-wash),transparent 70%),var(--mem-surface)}
.mem-panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
.mem-panel-head h3{font-family:var(--mem-serif);font-size:15px;font-weight:600;margin:0;letter-spacing:-.01em}
.mem-panel-head span{font-family:var(--mem-mono);font-size:9px;color:var(--mem-ink-3);letter-spacing:.08em}
.mem-contract-mini{padding:9px 0;border-top:1px solid var(--mem-line-soft);display:flex;flex-direction:column;gap:3px}
.mem-contract-mini:first-of-type{border-top:0;padding-top:0}
.mem-contract-mini p{margin:0;font-size:11.5px;line-height:1.6;color:var(--mem-ink);display:-webkit-box;-webkit-line-clamp:2;
  -webkit-box-orient:vertical;overflow:hidden}
.mem-contract-mini span{font-family:var(--mem-mono);font-size:8.5px;color:var(--mem-ink-3);letter-spacing:.04em}
.mem-budget{display:flex;flex-direction:column;gap:5px;margin-top:10px;padding-top:10px;border-top:1px solid var(--mem-line-soft)}
.mem-budget-top{display:flex;align-items:center;justify-content:space-between;font-family:var(--mem-mono);font-size:9px;color:var(--mem-ink-3)}
.mem-live{display:flex;align-items:center;gap:7px;font-size:11px;color:var(--mem-ink-2);padding:5px 0;min-width:0}
.mem-live i{width:5px;height:5px;border-radius:50%;background:var(--mem-teal);flex:none;box-shadow:0 0 0 3px var(--mem-teal-wash)}
.mem-live span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mem-live code{margin-left:auto;font-family:var(--mem-mono);font-size:8.5px;color:var(--mem-ink-3);flex:none}
.mem-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:7px;padding:28px 16px;
  color:var(--mem-ink-3);font-size:11.5px;line-height:1.7}
.mem-empty svg{color:var(--mem-ink-3);opacity:.65}
.mem-empty b{font-weight:600;color:var(--mem-ink-2);font-size:12.5px}
.mem-loading{display:flex;align-items:center;justify-content:center;gap:10px;padding:64px 20px;color:var(--mem-ink-3);font-size:12px}
.mem-spin{width:15px;height:15px;border-radius:50%;border:1.5px solid var(--mem-line);border-top-color:var(--mem-teal);animation:mem-spin .8s linear infinite}
.mem-skeleton{height:74px;border-radius:12px;background:linear-gradient(100deg,var(--mem-line-soft) 30%,var(--mem-surface) 50%,var(--mem-line-soft) 70%);
  background-size:220% 100%;animation:mem-shimmer 1.4s linear infinite}

/* ---------------------------------------------------------------- timeline */
.mem-filterbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:20px}
.mem-seg{display:inline-flex;align-items:center;padding:2px;border:1px solid var(--mem-line-soft);border-radius:8px;background:var(--mem-surface)}
.mem-seg button{height:25px;padding:0 9px;border:0;border-radius:6px;background:transparent;color:var(--mem-ink-3);font:inherit;font-size:10.5px;
  cursor:pointer;white-space:nowrap;transition:background .16s,color .16s}
.mem-seg button[aria-pressed=true]{background:var(--mem-teal-wash);color:var(--mem-teal-strong);font-weight:600}
.mem-seg button:hover{color:var(--mem-ink)}
.mem-filter-count{margin-left:auto;font-family:var(--mem-mono);font-size:9px;color:var(--mem-ink-3);letter-spacing:.08em;white-space:nowrap}
.mem-month{margin:0 0 20px}
.mem-month-head{position:sticky;top:87px;z-index:5;display:flex;align-items:baseline;gap:10px;padding:6px 0 8px;
  background:linear-gradient(var(--mem-canvas) 70%,transparent);font-family:var(--mem-mono);font-size:10px;letter-spacing:.1em;color:var(--mem-ink-3)}
.mem-month-head b{font-family:var(--mem-serif);font-size:16px;font-weight:550;letter-spacing:-.01em;color:var(--mem-ink)}
.mem-month-head span{margin-left:auto;font-size:8.5px;opacity:.8}
.mem-timeline{position:relative;padding-left:23px}
.mem-timeline::before{content:"";position:absolute;left:5px;top:4px;bottom:4px;width:1px;background:var(--mem-line)}
.mem-tl-item{position:relative;margin-bottom:8px}
.mem-tl-item::before{content:"";position:absolute;left:-21.5px;top:22px;width:4px;height:4px;border-radius:50%;border:1.5px solid var(--mem-ink-3);
  background:var(--mem-canvas);opacity:.65}
.mem-tl-item--hot::before{border-color:var(--mem-teal);background:var(--mem-teal)}
.mem-tl-item--warm::before{border-color:var(--mem-brass);background:var(--mem-brass)}
.mem-tl-item .mem-memory{grid-template-columns:32px minmax(0,1fr) 92px;padding:12px 14px}
.mem-tl-day{font-family:var(--mem-mono);font-size:15px;color:var(--mem-ink-3);line-height:1.25;padding-top:1px;text-align:center}
.mem-tl-day small{display:block;font-size:7.5px;letter-spacing:.08em;opacity:.75;text-transform:uppercase}
.mem-tl-body{min-width:0}

/* ---------------------------------------------------------------- topics */
.mem-topic-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(236px,1fr));gap:11px}
.mem-topic{position:relative;display:flex;flex-direction:column;gap:10px;padding:14px 15px;border:1px solid var(--mem-line-soft);border-radius:13px;
  background:var(--mem-surface);cursor:pointer;transition:border-color .16s,box-shadow .16s,transform .16s;min-height:132px;
  animation:mem-rise .4s cubic-bezier(.2,.7,.2,1) both}
.mem-topic:hover{border-color:var(--mem-line);box-shadow:var(--mem-shadow);transform:translateY(-1px)}
.mem-topic-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.mem-topic h3{font-size:13px;font-weight:600;line-height:1.45;margin:0;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;
  -webkit-line-clamp:2;-webkit-box-orient:vertical}
.mem-topic p{margin:0;font-size:10.5px;line-height:1.6;color:var(--mem-ink-3);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mem-ring{position:relative;width:36px;height:36px;flex:none}
.mem-ring svg{position:absolute;inset:0;transform:rotate(-90deg)}
.mem-ring b{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--mem-mono);font-size:8px;color:var(--mem-ink-2);font-weight:500}
.mem-topic-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:8px;border-top:1px solid var(--mem-line-soft)}
.mem-inbox{border:1px solid var(--mem-brass);border-radius:14px;background:linear-gradient(130deg,var(--mem-brass-wash),transparent 72%),var(--mem-surface);
  padding:14px 16px;margin-bottom:18px}
.mem-inbox-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.mem-inbox-head h3{font-family:var(--mem-serif);font-size:15px;font-weight:600;margin:0}
.mem-inbox-head span{font-family:var(--mem-mono);font-size:8.5px;letter-spacing:.08em;color:var(--mem-brass);border:1px solid color-mix(in srgb,var(--mem-brass) 35%,transparent);border-radius:99px;padding:2px 6px}
.mem-inbox-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--mem-line-soft)}
.mem-inbox-row:first-of-type{border-top:0}
.mem-inbox-row b{font-size:12px;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mem-inbox-row span{font-family:var(--mem-mono);font-size:8.5px;color:var(--mem-ink-3);flex:none}
.mem-inbox-row .mem-btn{margin-left:auto;flex:none}

/* ---------------------------------------------------------------- contracts */
.mem-budget-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;border:1px solid var(--mem-line-soft);
  border-radius:14px;background:linear-gradient(135deg,var(--mem-teal-wash),transparent 60%),var(--mem-surface);padding:15px 17px;margin-bottom:20px}
.mem-budget-card h3{font-family:var(--mem-serif);font-size:16px;font-weight:600;margin:0 0 4px}
.mem-budget-card p{margin:0;font-size:11px;color:var(--mem-ink-3)}
.mem-budget-card .mem-meter{height:6px;margin-top:9px}
.mem-budget-num{font-family:var(--mem-mono);font-size:10px;color:var(--mem-ink-2);white-space:nowrap;text-align:right}
.mem-budget-num b{display:block;font-family:var(--mem-serif);font-size:24px;font-weight:550;color:var(--mem-ink);letter-spacing:-.02em;line-height:1.1}
.mem-contract-list{display:flex;flex-direction:column;gap:7px}
.mem-contract{display:flex;align-items:flex-start;gap:10px;padding:11px 13px;border:1px solid var(--mem-line-soft);border-radius:11px;background:var(--mem-surface)}
.mem-contract-body{min-width:0;flex:1}
.mem-contract-body p{margin:0;font-size:12px;line-height:1.6}
.mem-contract-meta{display:flex;align-items:center;gap:6px;margin-top:5px;flex-wrap:wrap}
.mem-contract-actions{display:flex;align-items:center;gap:4px;flex:none}
.mem-compose{border:1px solid var(--mem-line);border-radius:14px;background:var(--mem-surface);padding:14px 15px;margin-bottom:20px}
.mem-compose h3{font-family:var(--mem-serif);font-size:15px;font-weight:600;margin:0 0 9px}
.mem-textarea{width:100%;min-height:70px;resize:vertical;border:1px solid var(--mem-line);border-radius:9px;background:var(--mem-canvas);
  color:var(--mem-ink);font:inherit;font-size:12px;line-height:1.65;padding:9px 11px;outline:none;transition:border-color .16s,box-shadow .16s}
.mem-textarea:focus{border-color:var(--mem-teal);box-shadow:0 0 0 3px var(--mem-teal-wash)}
.mem-compose-foot{display:flex;align-items:center;gap:9px;margin-top:9px;flex-wrap:wrap}
.mem-compose-foot .mem-hint{font-size:10px;color:var(--mem-ink-3);margin-right:auto}
.mem-proposal{border:1px solid var(--mem-brass);border-radius:12px;background:var(--mem-surface);padding:12px 14px;margin-bottom:7px}
.mem-proposal p{margin:0 0 6px;font-size:12px;line-height:1.6}
.mem-proposal-foot{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}
.mem-proposal-foot .mem-hint{margin-right:auto;font-size:10px;color:var(--mem-ink-3)}
.mem-conflict{margin-top:9px;padding:9px 11px;border-radius:8px;border:1px solid var(--mem-danger);background:var(--mem-danger-wash)}
.mem-conflict p{margin:0 0 6px;font-size:11px;color:var(--mem-danger);line-height:1.6}
.mem-conflict select{max-width:100%;height:28px;border:1px solid var(--mem-line);border-radius:6px;background:var(--mem-canvas);
  color:var(--mem-ink);font:inherit;font-size:11px;padding:0 6px}
.mem-superseded{margin-top:22px}
.mem-superseded summary{cursor:pointer;font-family:var(--mem-mono);font-size:9.5px;letter-spacing:.08em;color:var(--mem-ink-3);padding:5px 0}
.mem-superseded .mem-contract{opacity:.68}
.mem-strike{text-decoration:line-through;text-decoration-color:var(--mem-ink-3)}

/* ---------------------------------------------------------------- settings */
.mem-settings-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(280px,.65fr);gap:22px;align-items:start}
.mem-form-card{border:1px solid var(--mem-line-soft);border-radius:14px;background:var(--mem-surface);padding:17px 18px;margin-bottom:16px}
.mem-form-card h2{font-family:var(--mem-serif);font-size:19px;font-weight:550;letter-spacing:-.015em;margin:2px 0 3px}
.mem-form-card>p{margin:4px 0 14px;font-size:11.5px;color:var(--mem-ink-3);line-height:1.65}
.mem-profile-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px}
.mem-profile{position:relative;text-align:left;border:1px solid var(--mem-line);border-radius:10px;background:var(--mem-canvas);padding:10px 10px 9px;
  cursor:pointer;font:inherit;color:var(--mem-ink);transition:border-color .16s,background .16s,transform .16s}
.mem-profile:hover{border-color:var(--mem-ink-3);transform:translateY(-1px)}
.mem-profile[aria-pressed=true]{border-color:var(--mem-teal);background:var(--mem-teal-wash);box-shadow:inset 0 0 0 1px var(--mem-teal)}
.mem-profile b{display:block;font-family:var(--mem-serif);font-size:14px;font-weight:600;letter-spacing:-.01em}
.mem-profile em{display:block;font-style:normal;font-family:var(--mem-mono);font-size:8px;letter-spacing:.08em;color:var(--mem-ink-3);margin-top:2px;text-transform:uppercase}
.mem-profile[aria-pressed=true] em{color:var(--mem-teal-strong)}
.mem-profile span{display:block;font-size:9.5px;color:var(--mem-ink-3);line-height:1.45;margin-top:6px}
.mem-profile-check{position:absolute;top:7px;right:7px;color:var(--mem-teal-strong)}
.mem-field-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.mem-field{display:flex;flex-direction:column;gap:4px;margin-bottom:10px;min-width:0}
.mem-field label{font-size:10px;color:var(--mem-ink-3);display:flex;align-items:center;justify-content:space-between;gap:8px}
.mem-field label em{font-family:var(--mem-mono);font-style:normal;font-size:8.5px;opacity:.75}
.mem-input{width:100%;height:31px;border:1px solid var(--mem-line);border-radius:7px;background:var(--mem-canvas);color:var(--mem-ink);
  font:inherit;font-size:11.5px;padding:0 9px;outline:none;transition:border-color .16s,box-shadow .16s}
.mem-input:focus{border-color:var(--mem-teal);box-shadow:0 0 0 3px var(--mem-teal-wash)}
.mem-input--mono{font-family:var(--mem-mono);font-size:10.5px}
.mem-hint{font-size:10px;color:var(--mem-ink-3);line-height:1.6}
.mem-note{border-left:2px solid var(--mem-brass);padding:2px 0 2px 10px;font-size:10.5px;color:var(--mem-ink-2);line-height:1.7;margin:10px 0}
.mem-savebar{display:flex;align-items:center;gap:9px;justify-content:flex-end;margin-top:4px}
.mem-savebar span{margin-right:auto;font-size:10px;color:var(--mem-ink-3)}
.mem-kv{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--mem-line-soft);font-size:11px}
.mem-kv:first-of-type{border-top:0;padding-top:0}
.mem-kv span{color:var(--mem-ink-3)}
.mem-kv b{font-weight:500;font-family:var(--mem-mono);font-size:9.5px;color:var(--mem-ink-2);text-align:right;overflow:hidden;text-overflow:ellipsis}
.mem-ws-row{padding:8px 0;border-top:1px solid var(--mem-line-soft);min-width:0}
.mem-ws-row:first-of-type{border-top:0;padding-top:0}
.mem-ws-name{display:flex;align-items:center;gap:6px;font-size:11px;min-width:0}
.mem-ws-name b{font-weight:500;color:var(--mem-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mem-ws-name em{font-style:normal;font-family:var(--mem-mono);font-size:8px;color:var(--mem-teal-strong);background:var(--mem-teal-wash);border-radius:4px;padding:1px 5px;flex:none}
.mem-ws-path{display:block;margin-top:3px;font-family:var(--mem-mono);font-size:9px;color:var(--mem-ink-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mem-danger-zone{border:1px dashed var(--mem-line);border-radius:10px;padding:11px 12px;margin-top:12px}
.mem-danger-zone summary{cursor:pointer;font-size:11px;color:var(--mem-danger)}
.mem-danger-zone p{font-size:10px;color:var(--mem-ink-3);line-height:1.65;margin:8px 0}
.mem-danger-zone .mem-field-row{align-items:end}

/* ---------------------------------------------------------------- search */
.mem-searchview{animation:mem-rise .3s ease both}
.mem-search-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid var(--mem-line-soft)}
.mem-search-meta h2{font-family:var(--mem-serif);font-size:21px;font-weight:550;margin:0;letter-spacing:-.02em}
.mem-search-meta h2 q{color:var(--mem-teal-strong);font-style:normal}
.mem-search-meta span{font-size:10.5px;color:var(--mem-ink-3)}
.mem-search-meta .mem-link{margin-left:auto}
.mem-result{display:block;width:100%;text-align:left;border:1px solid transparent;border-bottom-color:var(--mem-line-soft);border-radius:0;
  background:transparent;padding:13px 4px;cursor:pointer;font:inherit;color:var(--mem-ink);transition:background .14s}
.mem-result:hover{background:var(--mem-teal-wash)}
.mem-result-top{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.mem-result b{font-size:12.5px;font-weight:600}
.mem-result p{margin:3px 0 0;font-size:11px;line-height:1.65;color:var(--mem-ink-2)}
.mem-result mark{background:var(--mem-brass-wash);color:inherit;border-radius:2px;padding:0 1px}

/* ---------------------------------------------------------------- reader */
.mem-reader-scrim{position:absolute;inset:0;z-index:60;background:rgba(10,12,16,.22);backdrop-filter:blur(2px);animation:mem-fade .18s ease both}
.mem-reader{position:absolute;top:0;right:0;bottom:0;width:min(640px,94%);z-index:61;display:flex;flex-direction:column;
  background:var(--mem-canvas);border-left:1px solid var(--mem-line);box-shadow:-30px 0 60px -40px rgba(0,0,0,.5);
  animation:mem-slide .26s cubic-bezier(.2,.7,.2,1) both}
body[data-ds-dark-theme] .mem-reader{box-shadow:-30px 0 70px -40px #000}
.mem-reader-head{padding:17px 20px 13px;border-bottom:1px solid var(--mem-line-soft);display:flex;align-items:flex-start;gap:12px;flex:none}
.mem-reader-head h2{font-family:var(--mem-serif);font-size:22px;font-weight:550;letter-spacing:-.02em;line-height:1.25;margin:3px 0 0;min-width:0}
.mem-reader-head .mem-iconbtn{margin-left:auto}
.mem-reader-meta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:8px}
.mem-reader-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding:9px 20px;border-bottom:1px solid var(--mem-line-soft);flex:none;background:var(--mem-surface)}
.mem-reader-actions .mem-hint{margin-left:auto}
.mem-reader-body{flex:1;overflow-y:auto;padding:22px 24px 60px;overscroll-behavior:contain}
.mem-reader-body::-webkit-scrollbar{width:9px}
.mem-reader-body::-webkit-scrollbar-thumb{background:var(--mem-line);border-radius:99px;border:2px solid transparent;background-clip:padding-box}
.mem-md{font-size:12.5px;line-height:1.82;color:var(--mem-ink)}
.mem-md h1,.mem-md h2,.mem-md h3,.mem-md h4{font-family:var(--mem-serif);font-weight:600;letter-spacing:-.012em;line-height:1.35;margin:1.5em 0 .5em}
.mem-md h1{font-size:22px}.mem-md h2{font-size:18px;padding-bottom:5px;border-bottom:1px solid var(--mem-line-soft)}
.mem-md h3{font-size:15px}.mem-md h4{font-size:13px}
.mem-md p{margin:.7em 0}
.mem-md ul,.mem-md ol{margin:.55em 0;padding-left:1.35em}
.mem-md li{margin:.2em 0}
.mem-md li::marker{color:var(--mem-ink-3)}
.mem-md code{font-family:var(--mem-mono);font-size:.88em;background:var(--dsw-alias-markdown-inline-code,var(--mem-line-soft));border-radius:4px;padding:.12em .34em}
.mem-md pre{margin:.9em 0;padding:11px 13px;border-radius:9px;background:var(--dsw-alias-markdown-code-block,var(--mem-surface));border:1px solid var(--mem-line-soft);overflow:auto}
.mem-md pre code{background:none;padding:0;font-size:11px;line-height:1.7}
.mem-md blockquote{margin:.8em 0;padding:.2em 0 .2em 12px;border-left:2px solid var(--mem-brass);color:var(--mem-ink-2)}
.mem-md hr{border:0;border-top:1px solid var(--mem-line);margin:1.4em 0}
.mem-md a{color:var(--mem-teal-strong);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--mem-teal) 35%,transparent);text-underline-offset:2px}
.mem-md .mem-md-link{border:0;background:none;padding:0;font:inherit;color:var(--mem-teal-strong);text-decoration:underline;cursor:pointer;text-align:left}
.mem-md strong{font-weight:650;color:var(--mem-ink)}

/* ---------------------------------------------------------------- toast */
.mem-toast{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:8px;
  max-width:min(480px,92%);padding:9px 13px;border-radius:9px;border:1px solid var(--mem-line);background:var(--mem-surface);
  box-shadow:0 14px 36px -20px rgba(0,0,0,.45);font-size:11.5px;color:var(--mem-ink);animation:mem-toast-in .22s cubic-bezier(.2,.7,.2,1) both}
.mem-toast svg{flex:none;color:var(--mem-teal)}
.mem-toast--error svg{color:var(--mem-danger)}

/* ---------------------------------------------------------------- motion */
@keyframes mem-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes mem-fade{from{opacity:0}to{opacity:1}}
@keyframes mem-slide{from{transform:translateX(26px);opacity:.4}to{transform:none;opacity:1}}
@keyframes mem-star-in{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes mem-toast-in{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes mem-spin{to{transform:rotate(360deg)}}
@keyframes mem-shimmer{to{background-position:-120% 0}}

/* ---------------------------------------------------------------- responsive */
@media (max-width:980px){
  .mem-hero{grid-template-columns:1fr}
  .mem-hero-copy{padding-bottom:0}
  .mem-hero-copy h1{max-width:18ch}
  .mem-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mem-cols{grid-template-columns:1fr}
  .mem-rail{position:static;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
  .mem-settings-grid{grid-template-columns:1fr}
  .mem-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:720px){
  .mem-host{padding-top:calc(20px + var(--dsh-frame-top-clearance,0px))}
  .mem-top-in{padding:11px 16px 0}
  .mem-page{padding:20px 16px 56px}
  .mem-top-tools{flex-wrap:wrap;justify-content:flex-end}
  .mem-search{order:3;max-width:none;flex-basis:100%;min-width:0}
  .mem-identity{gap:10px}
  .mem-wordmark span{display:none}
  .mem-memory{grid-template-columns:minmax(0,1fr)!important}
  .mem-memory-side{flex-direction:row;align-items:center;justify-content:space-between;grid-column:1/-1}
  .mem-memory-side .mem-strength{max-width:150px}
  .mem-rail{grid-template-columns:1fr}
  .mem-reader{width:100%;border-left:0}
  .mem-reader-body{padding:18px 18px 48px}
  .mem-reader-head{padding:14px 16px 11px}
  .mem-reader-actions{padding:8px 16px}
  .mem-month-head{top:105px}
  .mem-tl-item .mem-memory{grid-template-columns:28px minmax(0,1fr)!important}
  .mem-tl-item .mem-memory-side{grid-column:2}
  .mem-field-row{grid-template-columns:1fr}
  .mem-topic-grid{grid-template-columns:1fr}
  .mem-budget-card{grid-template-columns:1fr}
  .mem-budget-num{text-align:left}
  .mem-sky-card{min-height:280px}
}
/* Container queries: the same studio renders in the full main panel, in the
   Settings dialog and in narrow windows, so layout follows its own width. */
@container mem-studio (max-width:980px){
  .mem-page{padding:26px 24px 64px}
  .mem-hero{grid-template-columns:1fr}
  .mem-hero-copy{padding-bottom:0}
  .mem-hero-copy h1{max-width:20ch;font-size:clamp(28px,5.2cqw,46px)}
  .mem-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mem-cols{grid-template-columns:1fr}
  .mem-rail{position:static;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
  .mem-settings-grid{grid-template-columns:1fr}
  .mem-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container mem-studio (max-width:760px){
  .mem-top-in{padding:11px 16px 0}
  .mem-page{padding:20px 16px 56px}
  .mem-top-tools{flex-wrap:wrap;justify-content:flex-end}
  .mem-search{order:3;max-width:none;flex-basis:100%;min-width:0}
  .mem-identity{gap:10px}
  .mem-wordmark span{display:none}
  .mem-rail{grid-template-columns:1fr}
  .mem-field-row{grid-template-columns:1fr}
  .mem-budget-card{grid-template-columns:1fr}
  .mem-budget-num{text-align:left}
  .mem-reader{width:100%;border-left:0}
  .mem-reader-body{padding:18px 18px 48px}
  .mem-reader-head{padding:14px 16px 11px}
  .mem-reader-actions{padding:8px 16px}
}

@media (prefers-reduced-motion:reduce){
  .mem-studio *,.mem-studio *::before,.mem-studio *::after{animation-duration:.001ms!important;animation-delay:0ms!important;transition-duration:.001ms!important}
}
`;

    const styleId = "dsh-archivist-studio-style";
    if (typeof document !== "undefined" && !document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    //#region icons + primitives
    const ICONS = {
      search: ["M10.7 17.4a6.7 6.7 0 1 1 0-13.4 6.7 6.7 0 0 1 0 13.4Z", "M15.6 15.6 20 20"],
      close: ["M6 6l12 12", "M18 6 6 18"],
      refresh: ["M20 11.5a8 8 0 1 1-2.4-5.7", "M20 3.8v5.4h-5.4"],
      spark: ["M12 3.5l1.6 5.1 5.1 1.6-5.1 1.6L12 17l-1.6-5.2-5.1-1.6 5.1-1.6L12 3.5Z", "M18.5 16.5l.7 2.2 2.2.7-2.2.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7.7-2.2Z"],
      pin: ["M9 4h6", "M10 4v5.2L7.6 12a1 1 0 0 0 .8 1.6h7.2a1 1 0 0 0 .8-1.6L14 9.2V4", "M12 13.6V21"],
      archive: ["M4 7.5h16v12H4z", "M3 4h18v3.5H3z", "M9.5 11h5"],
      chevron: ["M6 9l6 6 6-6"],
      copy: ["M9 9h10v11H9z", "M5 15V4h10"],
      check: ["M5 12.5l4.2 4.2L19 7"],
      alert: ["M12 3.5 22 20H2L12 3.5Z", "M12 9v4.6", "M12 17h.01"],
      plus: ["M12 5v14", "M5 12h14"],
      arrow: ["M5 12h14", "M13 6l6 6-6 6"],
      book: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 0 4 23V5.5Z", "M4 18.5A2.5 2.5 0 0 1 6.5 16H20"],
      clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5.2l3.4 2"],
      layers: ["M12 3 3 7.5 12 12l9-4.5L12 3Z", "M3 12.2l9 4.5 9-4.5", "M3 16.8l9 4.5 9-4.5"],
      shield: ["M12 3.2 20 6v5.4c0 4.4-3.1 7.7-8 9.4-4.9-1.7-8-5-8-9.4V6l8-2.8Z", "M8.8 12l2.2 2.2 4.3-4.4"],
      settings: ["M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z", "M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.12.6.63 1.03 1.24 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z"],
      star: ["M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.6Z"],
      grid: ["M4 4h6.5v6.5H4z", "M13.5 4H20v6.5h-6.5z", "M4 13.5h6.5V20H4z", "M13.5 13.5H20V20h-6.5z"],
      inbox: ["M4 13h4l1.2 2.2h5.6L16 13h4", "M4 13V6h16v7", "M4 13v5h16v-5"],
      fork: ["M6 4v5.5A3.5 3.5 0 0 0 9.5 13H18", "M6 20v-4.5A3.5 3.5 0 0 1 9.5 12", "M15 9.5 18.5 13 15 16.5"],
      pause: ["M8 5v14", "M16 5v14"],
    };
    function Icon({ name, size = 16, className, style }) {
      const paths = ICONS[name] || ICONS.star;
      return h(
        "svg",
        {
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.6,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          className,
          style,
          "aria-hidden": "true",
        },
        paths.map((d, index) => h("path", { key: index, d })),
      );
    }

    const TIER_TEXT = { hot: "热", warm: "温", cold: "冷" };
    const KIND_TEXT = { session: "会话", topic: "主题", daily: "日摘要" };

    function cx(...items) {
      return items.filter(Boolean).join(" ");
    }

    function clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }

    function dayKey(date) {
      return typeof date === "string" && date.length >= 10 ? date.slice(0, 10) : "";
    }

    function monthLabel(date) {
      const key = dayKey(date);
      if (!key) return "未编年";
      const [year, month] = key.split("-");
      return `${year} 年 ${Number(month)} 月`;
    }

    function shortDate(date) {
      const key = dayKey(date);
      if (!key) return "";
      const [year, month, day] = key.split("-");
      const current = String(new Date().getFullYear());
      return year === current ? `${Number(month)}/${Number(day)}` : `${year.slice(2)}/${Number(month)}/${Number(day)}`;
    }

    function fullDate(date) {
      const key = dayKey(date);
      if (!key) return "未标注日期";
      const [year, month, day] = key.split("-");
      return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
    }

    function relativeTime(ms) {
      if (!ms) return "刚刚";
      const minutes = Math.max(0, Math.round((Date.now() - ms) / 60000));
      if (minutes < 1) return "刚刚";
      if (minutes < 60) return `${minutes} 分钟前`;
      const hours = Math.round(minutes / 60);
      if (hours < 24) return `${hours} 小时前`;
      return `${Math.round(hours / 24)} 天前`;
    }

    function kindText(card) {
      return card.inInbox ? "待晋升" : KIND_TEXT[card.kind] || card.kind;
    }

    function pct(value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return "—";
      return `${Math.round(value * 100)}%`;
    }

    function Button({ variant = "", size = "", icon, children, className, ...rest }) {
      return h(
        "button",
        {
          type: "button",
          className: cx("mem-btn", variant && `mem-btn--${variant}`, size && `mem-btn--${size}`, className),
          ...rest,
        },
        icon ? h(Icon, { name: icon, size: size === "sm" ? 12 : 14 }) : null,
        children,
      );
    }

    function Chip({ tone = "", mono = false, children, title }) {
      return h("span", { className: cx("mem-chip", tone && `mem-chip--${tone}`, mono && "mem-chip--mono"), title }, children);
    }

    function Tier({ tier, pinned }) {
      if (pinned) return h("span", { className: "mem-tier mem-tier--pin" }, "置顶");
      if (!tier) return null;
      return h("span", { className: cx("mem-tier", `mem-tier--${tier}`) }, TIER_TEXT[tier] || tier);
    }

    function Meter({ value, tone = "", thin = false }) {
      const width = value === null || value === undefined ? 0 : clamp(value, 0, 1) * 100;
      return h(
        "div",
        { className: cx("mem-meter", tone && `mem-meter--${tone}`), style: thin ? { height: 3 } : null },
        h("i", { style: { width: `${width}%` } }),
      );
    }

    function Ring({ value, tier, pinned }) {
      const radius = 15;
      const circumference = 2 * Math.PI * radius;
      const shown = pinned ? 1 : clamp(value ?? 0, 0, 1);
      const color = pinned ? "var(--mem-teal-strong)" : tier === "hot" ? "var(--mem-teal)" : tier === "warm" ? "var(--mem-brass)" : "var(--mem-ink-3)";
      return h(
        "div",
        { className: "mem-ring", title: pinned ? "置顶记忆不会衰减" : `强度 ${pct(shown)}` },
        h(
          "svg",
          { viewBox: "0 0 36 36", "aria-hidden": "true" },
          h("circle", { cx: 18, cy: 18, r: radius, fill: "none", stroke: "var(--mem-line-soft)", strokeWidth: 2 }),
          h("circle", {
            cx: 18,
            cy: 18,
            r: radius,
            fill: "none",
            stroke: color,
            strokeWidth: 2,
            strokeLinecap: "round",
            strokeDasharray: circumference,
            strokeDashoffset: circumference * (1 - shown),
          }),
        ),
        h("b", null, pinned ? "P" : pct(shown)),
      );
    }

    function Empty({ icon = "archive", title, hint }) {
      return h(
        "div",
        { className: "mem-empty" },
        h(Icon, { name: icon, size: 22 }),
        title ? h("b", null, title) : null,
        hint ? h("span", null, hint) : null,
      );
    }

    function ConfirmButton({ label, confirmLabel = "确认？", icon, onConfirm, variant = "ghost", disabled }) {
      const [armed, setArmed] = useState(false);
      const timer = useRef(0);
      useEffect(() => () => clearTimeout(timer.current), []);
      return h(
        Button,
        {
          size: "sm",
          variant: armed ? "danger" : variant,
          icon: armed ? "alert" : icon,
          disabled,
          "aria-label": armed ? confirmLabel : label,
          onClick: (event) => {
            event.stopPropagation();
            if (armed) {
              clearTimeout(timer.current);
              setArmed(false);
              onConfirm();
              return;
            }
            setArmed(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setArmed(false), 3800);
          },
        },
        armed ? confirmLabel : label,
      );
    }

    function Spinner({ label = "正在整理档案馆…" }) {
      return h("div", { className: "mem-loading" }, h("i", { className: "mem-spin" }), h("span", null, label));
    }

    function useLatest(value) {
      const ref = useRef(value);
      useEffect(() => {
        ref.current = value;
      }, [value]);
      return ref;
    }
    //#endregion

    //#region wire
    const API_ROOT = "/dsh-archivist/api";

    async function request(path, options = {}) {
      const { method = "GET", body, signal } = options;
      const headers = { Accept: "application/json" };
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        headers["x-dsh-archivist"] = "1";
      }
      let response;
      try {
        response = await fetch(API_ROOT + path, {
          method,
          headers,
          credentials: "same-origin",
          cache: "no-store",
          body: body === undefined ? undefined : JSON.stringify(body),
          signal,
        });
      } catch (error) {
        if (error && error.name === "AbortError") throw error;
        throw new Error("无法连接宿主。请在 dsh 桌面应用中打开记忆面板，或重启应用后再试。");
      }
      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (!response.ok || data.ok === false) {
        if (response.status === 401 || response.status === 403) {
          throw new Error("宿主拒绝了这次请求，请从 dsh 应用内重新打开记忆面板。");
        }
        throw new Error(data.error || `请求失败（HTTP ${response.status}）`);
      }
      return data;
    }

    function apiGet(path, params, signal) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params || {})) {
        if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
      }
      const suffix = query.toString();
      return request(`${path}${suffix ? `?${suffix}` : ""}`, { signal });
    }

    function apiPost(path, body) {
      return request(path, { method: "POST", body: body || {} });
    }
    //#endregion

    //#region markdown
    function stripFrontmatter(text) {
      return String(text || "").replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    }

    function resolveMdRef(baseRef, href) {
      const clean = href.split("#")[0];
      if (!clean) return "";
      const base = clean.startsWith("/") ? [] : String(baseRef || "").split("/").slice(0, -1);
      for (const part of clean.replace(/^\//, "").split("/")) {
        if (!part || part === ".") continue;
        if (part === "..") base.pop();
        else base.push(part);
      }
      return base.join("/");
    }

    function inlineMd(text, keyPrefix, baseRef, onOpenRef) {
      const nodes = [];
      const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/g;
      let last = 0;
      let match;
      let index = 0;
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) nodes.push(text.slice(last, match.index));
        const token = match[0];
        const key = `${keyPrefix}-${index++}`;
        if (token.startsWith("`")) {
          nodes.push(h("code", { key }, token.slice(1, -1)));
        } else if (token.startsWith("**")) {
          nodes.push(h("strong", { key }, token.slice(2, -2)));
        } else {
          const split = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
          if (!split) {
            nodes.push(token);
          } else {
            const [, label, href] = split;
            const external = /^https?:\/\//i.test(href);
            const memory = !external && /\.md($|#)/i.test(href);
            if (memory && onOpenRef) {
              nodes.push(
                h(
                  "button",
                  {
                    key,
                    type: "button",
                    className: "mem-md-link",
                    onClick: (event) => {
                      event.preventDefault();
                      onOpenRef(resolveMdRef(baseRef, href));
                    },
                  },
                  label,
                ),
              );
            } else if (external) {
              nodes.push(
                h("a", { key, href, target: "_blank", rel: "noreferrer noopener" }, label),
              );
            } else {
              nodes.push(label);
            }
          }
        }
        last = match.index + token.length;
      }
      if (last < text.length) nodes.push(text.slice(last));
      return nodes;
    }

    function Markdown({ text, baseRef, onOpenRef }) {
      const blocks = useMemo(() => {
        const source = stripFrontmatter(text).replace(/<a id="s\d+"><\/a>/g, "");
        const lines = source.split(/\r?\n/);
        const out = [];
        let paragraph = [];
        let list = null;
        let code = null;
        const flushParagraph = () => {
          if (paragraph.length === 0) return;
          out.push({ type: "p", text: paragraph.join(" ") });
          paragraph = [];
        };
        const flushList = () => {
          if (!list) return;
          out.push(list);
          list = null;
        };
        const flush = () => {
          flushParagraph();
          flushList();
        };
        for (const raw of lines) {
          const line = raw.replace(/\s+$/, "");
          if (code !== null) {
            if (/^\s*```/.test(line)) {
              out.push({ type: "code", text: code.join("\n") });
              code = null;
            } else {
              code.push(raw);
            }
            continue;
          }
          if (/^\s*```/.test(line)) {
            flush();
            code = [];
            continue;
          }
          if (!line.trim()) {
            flush();
            continue;
          }
          const heading = /^(#{1,4})\s+(.*)$/.exec(line);
          if (heading) {
            flush();
            out.push({ type: "h", level: clamp(heading[1].length + 1, 2, 4), text: heading[2] });
            continue;
          }
          if (/^---+$/.test(line.trim())) {
            flush();
            out.push({ type: "hr" });
            continue;
          }
          const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
          if (bullet) {
            flushParagraph();
            if (!list || list.type !== "ul") {
              flushList();
              list = { type: "ul", items: [] };
            }
            list.items.push(bullet[1]);
            continue;
          }
          const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
          if (ordered) {
            flushParagraph();
            if (!list || list.type !== "ol") {
              flushList();
              list = { type: "ol", items: [] };
            }
            list.items.push(ordered[1]);
            continue;
          }
          const quote = /^>\s?(.*)$/.exec(line);
          if (quote) {
            flush();
            out.push({ type: "quote", text: quote[1] });
            continue;
          }
          paragraph.push(line.trim());
        }
        if (code !== null) out.push({ type: "code", text: code.join("\n") });
        flush();
        return out;
      }, [text]);

      return h(
        "div",
        { className: "mem-md" },
        blocks.map((block, index) => {
          const key = `md-${index}`;
          if (block.type === "h") {
            return h(`h${block.level}`, { key }, inlineMd(block.text, key, baseRef, onOpenRef));
          }
          if (block.type === "p") {
            return h("p", { key }, inlineMd(block.text, key, baseRef, onOpenRef));
          }
          if (block.type === "ul" || block.type === "ol") {
            return h(
              block.type,
              { key },
              block.items.map((item, itemIndex) =>
                h("li", { key: `${key}-${itemIndex}` }, inlineMd(item, `${key}-${itemIndex}`, baseRef, onOpenRef)),
              ),
            );
          }
          if (block.type === "quote") {
            return h("blockquote", { key }, inlineMd(block.text, key, baseRef, onOpenRef));
          }
          if (block.type === "code") {
            return h("pre", { key }, h("code", null, block.text));
          }
          return h("hr", { key });
        }),
      );
    }
    //#endregion

    //#region sky chart
    const SKY = { left: 7, right: 95, top: 16, bottom: 82, maxAge: 120 };

    function skyX(age) {
      const clamped = clamp(age, 0, SKY.maxAge);
      const ratio = Math.log1p(clamped) / Math.log1p(SKY.maxAge);
      return SKY.left + ratio * (SKY.right - SKY.left);
    }

    function skyY(strength) {
      return SKY.bottom - clamp(strength, 0, 1) * (SKY.bottom - SKY.top);
    }

    function curvePath(halfLife) {
      const steps = 56;
      const points = [];
      for (let index = 0; index <= steps; index += 1) {
        const age = (index / steps) * SKY.maxAge;
        const strength = Math.pow(2, -age / Math.max(0.02, halfLife));
        points.push(`${index === 0 ? "M" : "L"}${skyX(age).toFixed(2)},${skyY(strength).toFixed(2)}`);
      }
      return points.join(" ");
    }

    function SkyChart({ cards, numbers, onOpen }) {
      const nodes = useMemo(() => {
        const now = Date.now();
        const candidates = cards
          .filter((card) => card.state && card.kind !== "daily" && !card.inInbox)
          .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0) || b.date.localeCompare(a.date))
          .slice(0, 40);
        return candidates.map((card, index) => {
          const age = Math.max(0, (now - Number(card.state.last_touch || now)) / 86400000);
          const strength = card.state.pinned ? 1 : card.strength ?? 0;
          return {
            card,
            age,
            strength,
            x: skyX(age),
            y: skyY(strength),
            size: 6.5 + Math.min(3.5, Number(card.state.touches || 1) * 0.6),
            delay: `${Math.min(420, index * 18)}ms`,
          };
        });
      }, [cards]);
      const halfLife = Math.max(0.05, numbers?.topicHalfLifeDays || 7);
      const hasNodes = nodes.length > 0;
      return h(
        "div",
        { className: "mem-sky-card" },
        h(
          "div",
          { className: "mem-card-head" },
          h(
            "div",
            null,
            h("div", { className: "mem-kicker" }, "Decay constellation"),
            h("h2", null, "记忆星图"),
          ),
          h(
            "div",
            { className: "mem-legend", "aria-label": "图例" },
            h("span", null, h("i", { className: "mem-dot mem-dot--hot" }), "热"),
            h("span", null, h("i", { className: "mem-dot mem-dot--warm" }), "温"),
            h("span", null, h("i", { className: "mem-dot mem-dot--cold" }), "冷"),
            h("span", null, h("i", { className: "mem-dot mem-dot--pin" }), "置顶"),
          ),
        ),
        h(
          "div",
          { className: "mem-sky" },
          h(
            "svg",
            { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
            h("rect", {
              x: SKY.left,
              y: skyY(1),
              width: SKY.right - SKY.left,
              height: skyY(0.5) - skyY(1),
              fill: "var(--mem-teal-wash)",
              opacity: 0.5,
            }),
            h("rect", {
              x: SKY.left,
              y: skyY(0.5),
              width: SKY.right - SKY.left,
              height: skyY(0.125) - skyY(0.5),
              fill: "var(--mem-brass-wash)",
              opacity: 0.32,
            }),
            [0, 0.125, 0.5, 1].map((value) =>
              h("line", {
                key: value,
                x1: SKY.left,
                x2: SKY.right,
                y1: skyY(value),
                y2: skyY(value),
                stroke: "var(--mem-line-soft)",
                strokeWidth: 0.35,
                strokeDasharray: value === 0.5 || value === 0.125 ? "1.4 1.8" : "0",
              }),
            ),
            [1, 7, 30, 90].map((age) =>
              h("line", {
                key: age,
                x1: skyX(age),
                x2: skyX(age),
                y1: SKY.top,
                y2: SKY.bottom,
                stroke: "var(--mem-line-soft)",
                strokeWidth: 0.3,
              }),
            ),
            h("path", {
              d: curvePath(halfLife),
              fill: "none",
              stroke: "var(--mem-teal)",
              strokeWidth: 0.8,
              strokeDasharray: "2.2 2",
              opacity: 0.7,
            }),
          ),
          [1, 7, 30, 90].map((age) =>
            h(
              "span",
              {
                key: age,
                style: {
                  position: "absolute",
                  left: `${skyX(age)}%`,
                  bottom: "4%",
                  transform: "translateX(-50%)",
                  fontFamily: "var(--mem-mono)",
                  fontSize: 8,
                  color: "var(--mem-ink-3)",
                  whiteSpace: "nowrap",
                },
              },
              `${age}d`,
            ),
          ),
          h(
            "span",
            {
              style: {
                position: "absolute",
                right: "1%",
                top: `${skyY(0.5) - 5.5}%`,
                fontFamily: "var(--mem-mono)",
                fontSize: 8,
                color: "var(--mem-brass)",
              },
            },
            "热 0.50",
          ),
          nodes.map((node) =>
            h(
              "button",
              {
                key: node.card.ref,
                type: "button",
                className: cx(
                  "mem-star",
                  node.card.state.pinned ? "mem-star--pin" : `mem-star--${node.card.tier || "cold"}`,
                ),
                style: { left: `${node.x}%`, top: `${node.y}%`, "--size": `${node.size}px`, "--delay": node.delay },
                onClick: () => onOpen(node.card.ref),
                "aria-label": `${node.card.title}，强度 ${pct(node.strength)}，${node.age.toFixed(0)} 天前触碰`,
              },
              h("i"),
              h("span", { className: "mem-star-label" }, node.card.title),
            ),
          ),
          !hasNodes
            ? h(
                "div",
                { className: "mem-sky-empty" },
                h("span", null, "星图还空着。", h("br"), "完成一轮对话后，记忆会在这里点亮。"),
              )
            : null,
        ),
        h(
          "div",
          { className: "mem-sky-foot" },
          h("span", null, "曲线 ", h("b", null, `S = ${halfLife}d`), " · 横轴为距上次触碰的时间"),
          h("span", null, hasNodes ? `${nodes.length} 个在场记忆` : "本地 Markdown"),
        ),
      );
    }
    //#endregion

    //#region overview
    function MemoryRow({ card, onOpen, showTopics = true }) {
      const tier = card.state?.pinned ? "pin" : card.tier;
      return h(
        "div",
        {
          className: "mem-memory",
          role: "button",
          tabIndex: 0,
          onClick: () => onOpen(card.ref),
          onKeyDown: (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onOpen(card.ref);
            }
          },
        },
        h(
          "div",
          { className: "mem-memory-main" },
          h(
            "div",
            { className: "mem-memory-top" },
            h(Tier, { tier: card.state?.pinned ? null : card.tier, pinned: card.state?.pinned }),
            card.inInbox ? h(Chip, { tone: "brass" }, "待晋升") : null,
            h(Chip, null, kindText(card)),
          ),
          h("h3", null, card.title),
          card.synopsis ? h("p", null, card.synopsis) : null,
          showTopics && card.topics.length > 0
            ? h(
                "div",
                { className: "mem-chips" },
                card.topics.slice(0, 3).map((topic) => h(Chip, { key: topic, tone: "teal" }, topic)),
                card.topics.length > 3 ? h(Chip, null, `+${card.topics.length - 3}`) : null,
              )
            : null,
        ),
        h(
          "div",
          { className: "mem-memory-side" },
          h("span", { className: "mem-date" }, shortDate(card.date)),
          h(
            "div",
            { className: "mem-strength", title: card.state?.pinned ? "置顶，不衰减" : `强度 ${pct(card.strength)}` },
            h(Meter, { value: card.strength, tone: card.tier, thin: true }),
            h("span", null, card.state?.pinned ? "P" : pct(card.strength)),
          ),
        ),
      );
    }

    function Overview({ snapshot, onOpen, onTab, onCompile, compiling, onRefresh, refreshing, notify }) {
      const cards = snapshot.cards;
      const counts = snapshot.counts;
      const active = snapshot.contracts.active;
      const budget = snapshot.contracts.budget;
      const recent = useMemo(
        () =>
          cards
            .filter((card) => card.kind !== "daily" && !card.inInbox)
            .slice()
            .sort(
              (a, b) =>
                (b.state?.pinned ? 1 : 0) - (a.state?.pinned ? 1 : 0) ||
                (b.strength ?? 0) - (a.strength ?? 0) ||
                b.date.localeCompare(a.date),
            )
            .slice(0, 6),
        [cards],
      );
      const totalMemories = counts.sessions + counts.topics;
      const hotShare = totalMemories > 0 ? counts.hot / totalMemories : 0;
      const warmShare = totalMemories > 0 ? counts.warm / totalMemories : 0;
      const budgetPct = budget.limit > 0 ? budget.chars / budget.limit : 0;
      const live = snapshot.live || [];
      const copy = (text, message) => {
        if (!navigator.clipboard) {
          notify(message || "已复制", "ok");
          return;
        }
        navigator.clipboard.writeText(text).then(
          () => notify(message || "已复制", "ok"),
          () => notify("复制失败，请手动选择路径", "error"),
        );
      };
      return h(
        "div",
        null,
        h(
          "section",
          { className: "mem-hero" },
          h(
            "div",
            { className: "mem-hero-copy" },
            h("div", { className: "mem-kicker" }, "Memory Studio · Local first"),
            h("h1", { className: "mem-display" }, "你的上下文，", h("br"), "不该随", h("em", null, "会话结束"), "。"),
            h(
              "p",
              null,
              "会话在这里沉淀为 Markdown 档案，按遗忘曲线重新浮现。重要的约定始终在场，过时的细节自然退到背景。",
            ),
            h(
              "div",
              { className: "mem-hero-actions" },
              h(
                Button,
                {
                  variant: "primary",
                  icon: "search",
                  onClick: () => {
                    const input = document.querySelector("[data-memory-search]");
                    if (input) input.focus();
                  },
                },
                "检索记忆",
              ),
              h(
                Button,
                { icon: "spark", onClick: onCompile, disabled: compiling || live.length === 0 },
                compiling ? "正在编译…" : "编译活跃会话",
              ),
              h(Button, { variant: "ghost", size: "sm", icon: "refresh", onClick: onRefresh, disabled: refreshing }, "刷新索引"),
            ),
            h(
              "div",
              { className: "mem-hero-foot" },
              h("span", null, h("b", null, cards.length), " 张记忆卡在场"),
              h("span", null, "·"),
              h("span", null, h("b", null, live.length), " 个活跃会话"),
              h("span", null, "·"),
              h("span", { title: snapshot.root }, "纯 Markdown 落盘"),
            ),
          ),
          h(SkyChart, { cards, numbers: snapshot.profile.numbers, onOpen }),
        ),
        h(
          "section",
          { className: "mem-stats", "aria-label": "记忆概览" },
          h(
            "div",
            { className: "mem-stat", style: { "--delay": "40ms" } },
            h("div", { className: "mem-stat-k" }, h("span", null, "会话记录"), h("code", null, "01")),
            h("div", { className: "mem-stat-v" }, h("b", null, counts.sessions), h("span", null, "份档案")),
            h(
              "div",
              { className: "mem-mini", "aria-hidden": "true" },
              h("i", { style: { width: `${Math.round(hotShare * 100)}%` } }),
              h("i", { style: { width: `${Math.round(warmShare * 100)}%` } }),
              h("i", { style: { width: `${Math.max(0, Math.round((1 - hotShare - warmShare) * 100))}%` } }),
            ),
            h("p", null, `${counts.hot} 热 · ${counts.warm} 温 · ${counts.cold} 冷`),
          ),
          h(
            "div",
            { className: "mem-stat", style: { "--delay": "90ms" } },
            h("div", { className: "mem-stat-k" }, h("span", null, "主题页"), h("code", null, "02")),
            h("div", { className: "mem-stat-v" }, h("b", null, counts.topics), h("span", null, "个主题")),
            h("p", null, counts.inbox > 0 ? `${counts.inbox} 个候选等待再次出现` : "主题集合保持收敛"),
          ),
          h(
            "div",
            { className: "mem-stat", style: { "--delay": "140ms" } },
            h("div", { className: "mem-stat-k" }, h("span", null, "热记忆"), h("code", null, "03")),
            h("div", { className: "mem-stat-v" }, h("b", null, counts.hot), h("span", null, "个仍在场")),
            h("p", null, `当前档案：${snapshot.profile.name === "custom" ? "自定义" : snapshot.profile.name}`),
          ),
          h(
            "div",
            { className: "mem-stat", style: { "--delay": "190ms" } },
            h("div", { className: "mem-stat-k" }, h("span", null, "生效契约"), h("code", null, "04")),
            h("div", { className: "mem-stat-v" }, h("b", null, active.length), h("span", null, "条约定")),
            h("div", { className: "mem-mini", "aria-hidden": "true" }, h("i", { style: { width: `${Math.min(100, budgetPct * 100)}%` } })),
            h("p", null, `预算 ${budget.chars} / ${budget.limit} 字符 · ${Math.round(budgetPct * 100)}%`),
          ),
        ),
        h(
          "div",
          { className: "mem-cols" },
          h(
            "section",
            { className: "mem-section" },
            h(
              "div",
              { className: "mem-section-head" },
              h(
                "div",
                null,
                h("div", { className: "mem-kicker" }, "Recently surfaced"),
                h("h2", null, "最近浮现"),
                h("p", null, "按强度与最近触碰排序；置顶记忆永远留在最前。"),
              ),
              h("button", { className: "mem-link", type: "button", onClick: () => onTab("timeline") }, "查看时间线 ", h(Icon, { name: "arrow", size: 11 })),
            ),
            recent.length > 0
              ? h("div", { className: "mem-list" }, recent.map((card) => h(MemoryRow, { key: card.ref, card, onOpen })))
              : h(Empty, { icon: "star", title: "星图还没有点亮", hint: "完成一轮对话后，空闲检查点会把会话编译成档案。" }),
          ),
          h(
            "aside",
            { className: "mem-rail" },
            h(
              "div",
              { className: "mem-panel mem-panel--wash" },
              h(
                "div",
                { className: "mem-panel-head" },
                h("h3", null, "契约速览"),
                h("span", null, `${active.length} ACTIVE`),
              ),
              active.length > 0
                ? active.slice(0, 4).map((contract) =>
                    h(
                      "div",
                      { className: "mem-contract-mini", key: contract.id },
                      h("p", { title: contract.text }, contract.text),
                      h("span", null, contract.since ? `since ${contract.since}` : "本工作区"),
                    ),
                  )
                : h(Empty, { icon: "shield", title: "暂无契约", hint: "你确认过的规则会在这里常驻，并进入系统提示。" }),
              h(
                "div",
                { className: "mem-budget" },
                h(
                  "div",
                  { className: "mem-budget-top" },
                  h("span", null, "提示预算"),
                  h("span", { style: budget.chars > budget.limit ? { color: "var(--mem-danger)" } : null }, `${budget.chars} / ${budget.limit}`),
                ),
                h(Meter, { value: Math.min(1, budgetPct), tone: budget.chars > budget.limit ? "warm" : "", thin: true }),
              ),
              h(
                "div",
                { style: { marginTop: 11, textAlign: "right" } },
                h(
                  "button",
                  { className: "mem-link", type: "button", onClick: () => onTab("contracts") },
                  "管理契约 ",
                  h(Icon, { name: "arrow", size: 11 }),
                ),
              ),
            ),
            h(
              "div",
              { className: "mem-panel" },
              h(
                "div",
                { className: "mem-panel-head" },
                h("h3", null, "索引与现场"),
                h("span", null, `${cards.length} CARDS`),
              ),
              live.length > 0
                ? live.slice(0, 3).map((session) =>
                    h(
                      "div",
                      { className: "mem-live", key: session.id, title: `${session.cwd} · ${relativeTime(session.updatedAt)}` },
                      h("i"),
                      h("span", null, session.title),
                      h("code", null, "LIVE"),
                    ),
                  )
                : h("div", { className: "mem-hint" }, "当前没有活跃会话。档案仍可检索，只是新的对话还没开始。"),
              h(
                "div",
                { className: "mem-kv", style: { marginTop: 8, paddingTop: 9 } },
                h("span", null, "记忆目录"),
                h("b", { title: snapshot.root }, snapshot.root),
              ),
              h(
                "div",
                { className: "mem-kv" },
                h("span", null, "工作区"),
                h("b", { title: snapshot.cwd }, snapshot.cwd),
              ),
              h(
                "div",
                { className: "mem-kv" },
                h("span", null, "模型可见"),
                h("b", null, "仅当前工作区"),
              ),
              h(
                "div",
                { style: { display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" } },
                h(
                  Button,
                  {
                    size: "sm",
                    icon: "copy",
                    onClick: () => copy(snapshot.root, "记忆目录已复制"),
                  },
                  "复制路径",
                ),
                h(
                  Button,
                  { size: "sm", icon: "spark", onClick: onCompile, disabled: compiling || live.length === 0 },
                  compiling ? "编译中…" : "立即编译",
                ),
              ),
            ),
          ),
        ),
      );
    }
    //#endregion

    //#region timeline
    const TIMELINE_FILTERS = [
      { id: "all", label: "全部" },
      { id: "session", label: "会话" },
      { id: "topic", label: "主题" },
      { id: "daily", label: "日摘要" },
      { id: "inbox", label: "待晋升" },
    ];

    function Timeline({ snapshot, onOpen }) {
      const [kind, setKind] = useState("all");
      const filtered = useMemo(() => {
        return snapshot.cards
          .filter((card) => {
            if (kind === "inbox") return card.inInbox;
            if (kind === "topic") return card.kind === "topic" && !card.inInbox;
            if (kind === "session") return card.kind === "session";
            if (kind === "daily") return card.kind === "daily";
            return true;
          })
          .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
      }, [snapshot, kind]);
      const groups = useMemo(() => {
        const map = new Map();
        for (const card of filtered) {
          const key = dayKey(card.date).slice(0, 7) || "unknown";
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(card);
        }
        return [...map.entries()];
      }, [filtered]);
      return h(
        "div",
        null,
        h(
          "div",
          { className: "mem-section-head" },
          h(
            "div",
            null,
            h("div", { className: "mem-kicker" }, "Chronicle"),
            h("h2", null, "时间线"),
            h("p", null, "按日期翻阅每一次落档；日摘要是当天所有会话的索引。"),
          ),
          h("span", { className: "mem-filter-count" }, `${filtered.length} 条记录`),
        ),
        h(
          "div",
          { className: "mem-filterbar" },
          h(
            "div",
            { className: "mem-seg", role: "group", "aria-label": "记录类型" },
            TIMELINE_FILTERS.map((item) =>
              h(
                "button",
                {
                  key: item.id,
                  type: "button",
                  "aria-pressed": kind === item.id,
                  onClick: () => setKind(item.id),
                },
                item.label,
              ),
            ),
          ),
        ),
        groups.length === 0
          ? h(Empty, { icon: "clock", title: "这个切片还没有记录", hint: "换一个类型，或者先完成一轮对话。" })
          : groups.map(([month, cards]) =>
              h(
                "section",
                { className: "mem-month", key: month },
                h(
                  "div",
                  { className: "mem-month-head" },
                  h("b", null, month === "unknown" ? "未编年" : monthLabel(cards[0].date)),
                  h("span", null, `${cards.length} 条`),
                ),
                h(
                  "div",
                  { className: "mem-timeline" },
                  cards.map((card) =>
                    h(
                      "div",
                      { className: cx("mem-tl-item", card.tier && `mem-tl-item--${card.tier}`), key: card.ref },
                      h("div", { className: "mem-memory", role: "button", tabIndex: 0, onClick: () => onOpen(card.ref), onKeyDown: (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onOpen(card.ref);
                        }
                      } },
                        h(
                          "div",
                          { className: "mem-tl-day" },
                          String(Number(dayKey(card.date).slice(8, 10)) || "·"),
                          h("small", null, dayKey(card.date) ? new Date(`${dayKey(card.date)}T00:00:00`).toLocaleDateString("zh-CN", { weekday: "short" }) : "—"),
                        ),
                        h(
                          "div",
                          { className: "mem-tl-body" },
                          h(
                            "div",
                            { className: "mem-memory-top" },
                            h(Tier, { tier: card.state?.pinned ? null : card.tier, pinned: card.state?.pinned }),
                            h(Chip, null, kindText(card)),
                            card.inInbox ? h(Chip, { tone: "brass" }, "候选") : null,
                          ),
                          h("h3", null, card.title),
                          card.synopsis ? h("p", null, card.synopsis) : null,
                          card.topics.length > 0
                            ? h(
                                "div",
                                { className: "mem-chips" },
                                card.topics.slice(0, 3).map((topic) => h(Chip, { key: topic, tone: "teal" }, topic)),
                              )
                            : null,
                        ),
                        h(
                          "div",
                          { className: "mem-memory-side" },
                          h("span", { className: "mem-date" }, dayKey(card.date).slice(0, 4)),
                          card.kind !== "daily"
                            ? h(
                                "div",
                                { className: "mem-strength", title: `强度 ${pct(card.strength)}` },
                                h(Meter, { value: card.strength, tone: card.tier, thin: true }),
                                h("span", null, card.state?.pinned ? "P" : pct(card.strength)),
                              )
                            : h(Chip, { mono: true }, "DIGEST"),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
      );
    }
    //#endregion

    //#region topics
    function Topics({ snapshot, onOpen, onPromote }) {
      const [busy, setBusy] = useState("");
      const inbox = snapshot.cards.filter((card) => card.inInbox);
      const topics = snapshot.cards
        .filter((card) => card.kind === "topic" && !card.inInbox)
        .sort(
          (a, b) =>
            (b.state?.pinned ? 1 : 0) - (a.state?.pinned ? 1 : 0) ||
            (b.strength ?? 0) - (a.strength ?? 0) ||
            b.date.localeCompare(a.date),
        );
      return h(
        "div",
        null,
        h(
          "div",
          { className: "mem-section-head" },
          h(
            "div",
            null,
            h("div", { className: "mem-kicker" }, "Topic atlas"),
            h("h2", null, "主题星丛"),
            h("p", null, "主题只从候选集中生长；第一次出现进入收件箱，再次出现才晋升为页。"),
          ),
          h("span", { className: "mem-filter-count" }, `${topics.length} 个主题 · ${inbox.length} 个候选`),
        ),
        inbox.length > 0
          ? h(
              "section",
              { className: "mem-inbox", "aria-label": "待晋升主题" },
              h(
                "div",
                { className: "mem-inbox-head" },
                h(Icon, { name: "inbox", size: 15 }),
                h("h3", null, "主题收件箱"),
                h("span", null, "INBOX"),
              ),
              inbox.map((card) =>
                h(
                  "div",
                  { className: "mem-inbox-row", key: card.ref },
                  h("b", null, card.title),
                  h("span", null, shortDate(card.date)),
                  h(
                    Button,
                    { size: "sm", variant: "ghost", onClick: () => onOpen(card.ref) },
                    "查看",
                  ),
                  h(
                    Button,
                    {
                      size: "sm",
                      variant: "primary",
                      disabled: busy === card.ref,
                      onClick: async () => {
                        setBusy(card.ref);
                        try {
                          await onPromote(card);
                        } catch {
                          // The host already surfaced the failure through a toast.
                        } finally {
                          setBusy("");
                        }
                      },
                    },
                    busy === card.ref ? "晋升中…" : "晋升",
                  ),
                ),
              ),
            )
          : null,
        topics.length === 0
          ? h(Empty, { icon: "grid", title: "还没有主题页", hint: "同一主题在第二个检查点再次出现时，会自动从收件箱晋升。" })
          : h(
              "div",
              { className: "mem-topic-grid" },
              topics.map((card, index) =>
                h(
                  "div",
                  {
                    className: "mem-topic",
                    key: card.ref,
                    role: "button",
                    tabIndex: 0,
                    style: { animationDelay: `${Math.min(240, index * 16)}ms` },
                    onClick: () => onOpen(card.ref),
                    onKeyDown: (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onOpen(card.ref);
                      }
                    },
                  },
                  h(
                    "div",
                    { className: "mem-topic-top" },
                    h(
                      "div",
                      { style: { minWidth: 0 } },
                      h("h3", null, card.title),
                      h(
                        "div",
                        { className: "mem-chips", style: { marginTop: 5 } },
                        h(Tier, { tier: card.state?.pinned ? null : card.tier, pinned: card.state?.pinned }),
                      ),
                    ),
                    h(Ring, { value: card.strength, tier: card.tier, pinned: card.state?.pinned }),
                  ),
                  card.synopsis ? h("p", null, card.synopsis) : null,
                  card.aliases.length > 0
                    ? h(
                        "div",
                        { className: "mem-chips" },
                        card.aliases.slice(0, 2).map((alias) => h(Chip, { key: alias }, `别名 · ${alias}`)),
                      )
                    : null,
                  h(
                    "div",
                    { className: "mem-topic-foot" },
                    h("span", { className: "mem-date" }, `${card.sessionCount || 0} 次会话`),
                    h("span", { className: "mem-date" }, card.date || "—"),
                  ),
                ),
              ),
            ),
      );
    }
    //#endregion

    //#region contracts
    function Contracts({ snapshot, onChanged, notify }) {
      const [text, setText] = useState("");
      const [adding, setAdding] = useState(false);
      const [addedConflicts, setAddedConflicts] = useState([]);
      const [busy, setBusy] = useState("");
      const [conflict, setConflict] = useState(null);
      const [supersede, setSupersede] = useState("");
      const active = snapshot.contracts.active || [];
      const proposals = snapshot.contracts.proposals || [];
      const superseded = snapshot.contracts.superseded || [];
      const budget = snapshot.contracts.budget;
      const overflow = budget.chars > budget.limit;

      const add = async () => {
        const value = text.replace(/\s+/g, " ").trim();
        if (!value) {
          notify("先写一条约定，再加入契约。", "error");
          return;
        }
        setAdding(true);
        try {
          const data = await apiPost("/contracts/add", { cwd: snapshot.cwd, text: value });
          setText("");
          setAddedConflicts(data.conflicts || []);
          notify(data.conflicts && data.conflicts.length > 0 ? "契约已加入，但和现有约定有重叠。" : "契约已加入，并会在下一轮进入系统提示。", data.conflicts && data.conflicts.length > 0 ? "error" : "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setAdding(false);
        }
      };

      const retract = async (contract) => {
        setBusy(contract.id);
        try {
          const data = await apiPost("/contracts/retract", { cwd: snapshot.cwd, id: contract.id });
          if (!data.ok) throw new Error("没有找到这条契约，可能已经被撤回。");
          notify("契约已撤回，历史仍保留在磁盘上。", "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setBusy("");
        }
      };

      const resolve = async (proposal, action, options = {}) => {
        setBusy(proposal.id);
        try {
          const data = await apiPost("/contracts/resolve", {
            cwd: snapshot.cwd,
            id: proposal.id,
            action,
            ...(options.supersede ? { supersede: options.supersede } : {}),
            ...(options.keep ? { keep: true } : {}),
          });
          if (action === "confirm" && data.resolved === false) {
            setConflict({ proposal, conflicts: data.conflicts || [] });
            setSupersede((data.conflicts || [])[0]?.id || "");
            notify("发现语义重叠，先选择怎么处理。", "error");
            return;
          }
          setConflict(null);
          setSupersede("");
          notify(action === "confirm" ? "提案已确认，契约进入系统提示。" : "提案已搁置，不会自动生效。", "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setBusy("");
        }
      };

      const contractCard = (contract, isSuperseded) =>
        h(
          "div",
          { className: "mem-contract", key: contract.id },
          h(
            "div",
            { className: "mem-contract-body" },
            h("p", { className: isSuperseded ? "mem-strike" : "" }, contract.text),
            h(
              "div",
              { className: "mem-contract-meta" },
              h(Chip, { mono: true }, "本工作区"),
              contract.since ? h(Chip, { mono: true }, `since ${contract.since}`) : null,
              isSuperseded && contract.until ? h(Chip, { mono: true }, `until ${contract.until}`) : null,
            ),
          ),
          !isSuperseded
            ? h(
                "div",
                { className: "mem-contract-actions" },
                h(ConfirmButton, {
                  label: "撤回",
                  confirmLabel: "确认撤回？",
                  icon: "archive",
                  disabled: busy === contract.id,
                  onConfirm: () => retract(contract),
                }),
              )
            : null,
        );

      return h(
        "div",
        null,
        h(
          "div",
          { className: "mem-section-head" },
          h(
            "div",
            null,
            h("div", { className: "mem-kicker" }, "Standing contracts"),
            h("h2", null, "契约"),
            h("p", null, "只收录你亲手写下或确认过的规则；预算溢出会被报告，绝不自动截断。"),
          ),
          h("span", { className: "mem-filter-count" }, `${active.length} 生效 · ${proposals.length} 待确认`),
        ),
        h(
          "section",
          { className: "mem-budget-card", "aria-label": "契约预算" },
          h(
            "div",
            null,
            h("h3", null, overflow ? "契约预算已溢出" : "契约预算"),
            h(
              "p",
              null,
              overflow
                ? `已超出 ${budget.chars - budget.limit} 字符。宿主会照常渲染全部契约，请手动撤回不再需要的条目。`
                : `系统提示中契约部分的上限为 ${budget.limit} 字符，当前占用 ${Math.round((budget.chars / budget.limit) * 100)}%。`,
            ),
            h(Meter, { value: Math.min(1, budget.chars / budget.limit), tone: overflow ? "warm" : "" }),
          ),
          h(
            "div",
            { className: "mem-budget-num" },
            h("b", { style: overflow ? { color: "var(--mem-danger)" } : null }, budget.chars),
            `/ ${budget.limit} chars`,
          ),
        ),
        h(
          "section",
          { className: "mem-compose" },
          h("h3", null, "写一条契约"),
          h("textarea", {
            className: "mem-textarea",
            value: text,
            maxLength: 1000,
            placeholder: "例如：提交前必须运行 npx tsc --noEmit；不要自动删除未跟踪文件。",
            onChange: (event) => setText(event.target.value),
            onKeyDown: (event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                add();
              }
            },
          }),
          h(
            "div",
            { className: "mem-compose-foot" },
            h("span", { className: "mem-hint" }, `仅当前工作区 · ${text.length} / 1000 · Ctrl/Cmd + Enter 加入`),
            h(Button, { variant: "primary", icon: "plus", onClick: add, disabled: adding || !text.trim() }, adding ? "加入中…" : "加入契约"),
          ),
          addedConflicts.length > 0
            ? h(
                "div",
                { className: "mem-conflict", style: { marginTop: 11 } },
                h("p", null, "新契约与以下生效契约语义重叠，请确认是否保留双方："),
                addedConflicts.map((item) => h("p", { key: item.id }, `· ${item.text}`)),
                h(Button, { size: "sm", variant: "ghost", onClick: () => setAddedConflicts([]) }, "知道了"),
              )
            : null,
        ),
        proposals.length > 0
          ? h(
              "section",
              { style: { marginBottom: 22 } },
              h(
                "div",
                { className: "mem-section-head", style: { marginBottom: 9 } },
                h("div", null, h("div", { className: "mem-kicker" }, "Proposals"), h("h2", { style: { fontSize: 19 } }, "待确认提案")),
              ),
              proposals.map((proposal) =>
                h(
                  "div",
                  { className: "mem-proposal", key: proposal.id },
                  h("p", null, proposal.text),
                  h(
                    "div",
                    { className: "mem-proposal-foot" },
                    h(Chip, { tone: "brass", mono: true }, "待确认"),
                    proposal.reason ? h("span", { className: "mem-hint" }, `理由：${proposal.reason}`) : null,
                    proposal.session ? h("span", { className: "mem-hint" }, `来自 ${proposal.session}`) : null,
                    h(
                      Button,
                      {
                        size: "sm",
                        variant: "primary",
                        icon: "check",
                        disabled: busy === proposal.id,
                        onClick: () => resolve(proposal, "confirm"),
                      },
                      "确认",
                    ),
                    h(
                      Button,
                      {
                        size: "sm",
                        variant: "ghost",
                        disabled: busy === proposal.id,
                        onClick: () => resolve(proposal, "dismiss"),
                      },
                      "搁置",
                    ),
                  ),
                  conflict && conflict.proposal.id === proposal.id
                    ? h(
                        "div",
                        { className: "mem-conflict" },
                        h("p", null, "这条提案和现有契约重叠。选择一条旧契约撤回，或让双方并存："),
                        conflict.conflicts.map((item) =>
                          h(
                            "label",
                            { key: item.id, style: { display: "flex", gap: 7, alignItems: "flex-start", fontSize: 11, padding: "3px 0", cursor: "pointer" } },
                            h("input", {
                              type: "radio",
                              name: `supersede-${proposal.id}`,
                              checked: supersede === item.id,
                              onChange: () => setSupersede(item.id),
                              style: { marginTop: 3 },
                            }),
                            h("span", null, item.text),
                          ),
                        ),
                        h(
                          "div",
                          { style: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7 } },
                          h(
                            Button,
                            {
                              size: "sm",
                              variant: "danger",
                              disabled: busy === proposal.id || !supersede,
                              onClick: () => resolve(proposal, "confirm", { supersede }),
                            },
                            "撤回所选并确认",
                          ),
                          h(
                            Button,
                            {
                              size: "sm",
                              disabled: busy === proposal.id,
                              onClick: () => resolve(proposal, "confirm", { keep: true }),
                            },
                            "保留双方",
                          ),
                          h(Button, { size: "sm", variant: "ghost", onClick: () => setConflict(null) }, "取消"),
                        ),
                      )
                    : null,
                ),
              ),
            )
          : null,
        h(
          "section",
          null,
          h(
            "div",
            { className: "mem-section-head", style: { marginBottom: 9 } },
            h("div", null, h("div", { className: "mem-kicker" }, "In force"), h("h2", { style: { fontSize: 19 } }, "生效中")),
            h("span", { className: "mem-filter-count" }, `${active.length} 条`),
          ),
          active.length === 0
            ? h(Empty, { icon: "shield", title: "没有生效契约", hint: "在下方写下第一条，或用会话中的 contract_propose 提案，再在这里确认。" })
            : h(
                "div",
                { className: "mem-contract-list" },
                active.map((contract) => contractCard(contract, false)),
              ),
        ),
        superseded.length > 0
          ? h(
              "details",
              { className: "mem-superseded" },
              h("summary", null, `已撤回的契约 · ${superseded.length}（仍在磁盘上，不参与提示）`),
              h("div", { className: "mem-contract-list", style: { marginTop: 8 } }, superseded.map((contract) => contractCard(contract, true))),
            )
          : null,
      );
    }
    //#endregion

    //#region settings
    const PROFILE_META = {
      standard: {
        label: "标准",
        en: "Standard",
        blurb: "均衡的默认档案，适合大多数工作区。",
      },
      light: {
        label: "轻量",
        en: "Light",
        blurb: "更快退场，让上下文保持克制。",
      },
      long: {
        label: "长期",
        en: "Long",
        blurb: "为跨月的长期项目保留更多余温。",
      },
      custom: {
        label: "自定义",
        en: "Custom",
        blurb: "只改数字，不改行为。",
      },
    };

    const NUMBER_FIELDS = [
      { key: "sessionHalfLifeDays", label: "会话初始半衰期", unit: "天", step: 0.5, min: 0.01 },
      { key: "sessionCapDays", label: "会话半衰期上限", unit: "天 · 0 = 不限", step: 1, min: 0 },
      { key: "topicHalfLifeDays", label: "主题初始半衰期", unit: "天", step: 0.5, min: 0.01 },
      { key: "topicCapDays", label: "主题半衰期上限", unit: "天 · 0 = 不限", step: 1, min: 0 },
      { key: "catalogCap", label: "常驻目录上限", unit: "条", step: 1, min: 1 },
      { key: "recentDays", label: "最近日摘要窗口", unit: "天", step: 1, min: 1 },
      { key: "hotThreshold", label: "热阈值", unit: "0 – 1", step: 0.01, min: 0, max: 1 },
      { key: "warmThreshold", label: "温阈值", unit: "0 – 1", step: 0.01, min: 0, max: 1 },
      { key: "recallBudgetChars", label: "每轮召回预算", unit: "字符", step: 100, min: 0 },
    ];

    function normalizeCwd(value) {
      return String(value || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
    }

    function NumberField({ label, unit, value, onChange, step, min, max }) {
      return h(
        "div",
        { className: "mem-field" },
        h("label", null, h("span", null, label), h("em", null, unit)),
        h("input", {
          className: "mem-input mem-input--mono",
          type: "number",
          value: Number.isFinite(Number(value)) ? Number(value) : 0,
          step: step ?? 1,
          min: min ?? 0,
          max: max,
          onChange: (event) => onChange(event.target.value === "" ? 0 : Number(event.target.value)),
        }),
      );
    }

    function Settings({ snapshot, onChanged, notify }) {
      const settings = snapshot.settings || {};
      const presets = snapshot.presets || {};
      const [root, setRoot] = useState(settings.root || "");
      const [profile, setProfile] = useState(settings.profile || "standard");
      const [override, setOverride] = useState(snapshot.profile.override || "");
      const [custom, setCustom] = useState(() => ({
        ...(presets.standard || {}),
        ...(settings.custom || {}),
      }));
      const [provider, setProvider] = useState(settings.compileProvider || "");
      const [model, setModel] = useState(settings.compileModel || "");
      const [dirty, setDirty] = useState(false);
      const [saving, setSaving] = useState(false);
      const [working, setWorking] = useState("");
      const [purgeText, setPurgeText] = useState("");
      const [purgeBusy, setPurgeBusy] = useState(false);
      const effective = snapshot.profile;
      const effectiveChoice = override || profile;
      const isCustom = effectiveChoice === "custom";
      const chosenNumbers = presets[profile] || effective.numbers;

      const mark = () => setDirty(true);
      const updateCustom = (key, value) => {
        setCustom((previous) => ({ ...previous, [key]: value }));
        mark();
      };

      const save = async () => {
        setSaving(true);
        try {
          const overrides = { ...(settings.workspaceOverrides || {}) };
          for (const key of Object.keys(overrides)) {
            if (normalizeCwd(key) === normalizeCwd(snapshot.cwd)) delete overrides[key];
          }
          if (override) overrides[snapshot.cwd] = override;
          await apiPost("/settings", {
            cwd: snapshot.cwd,
            root,
            profile,
            custom,
            compileProvider: provider.trim(),
            compileModel: model.trim(),
            workspaceOverrides: overrides,
          });
          setDirty(false);
          notify("设置已保存，下一轮上下文组装立即生效。", "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setSaving(false);
        }
      };

      const reindex = async () => {
        setWorking("reindex");
        try {
          const data = await apiPost("/reindex", { cwd: snapshot.cwd });
          notify(`索引与日摘要已重建：${data.cards} 张记忆卡，${data.daily || 0} 个日摘要。`, "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setWorking("");
        }
      };

      // Rebuild the derived pages and give every Topic Page that never had a
      // synthesized Topic State its deterministic placeholder (ADR-0022 §7).
      const resynthesize = async () => {
        setWorking("resynthesize");
        try {
          const data = await apiPost("/reindex", { cwd: snapshot.cwd });
          const topics = data.topics || 0;
          const sessions = data.sessions || 0;
          notify(
            topics > 0 || sessions > 0
              ? `已补全 ${topics} 个主题的当前结论（占位）、${sessions} 个会话的主题索引。下次编译这些主题时会自动综合。`
              : "没有需要整理的主题状态与会话主题索引。",
            "ok",
          );
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setWorking("");
        }
      };

      const compile = async () => {
        setWorking("compile");
        try {
          const data = await apiPost("/compile", { cwd: snapshot.cwd });
          if (data.compiled === 0) notify(data.message || "当前没有可编译的活跃会话。", "error");
          else notify(`已编译 ${data.compiled} 个活跃会话${data.errors && data.errors.length ? `，${data.errors.length} 个失败` : ""}。`, "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setWorking("");
        }
      };

      const purge = async () => {
        if (purgeText !== "PURGE") {
          notify("请输入 PURGE 以确认永久删除。", "error");
          return;
        }
        setPurgeBusy(true);
        try {
          const data = await apiPost("/purge", { cwd: snapshot.cwd, confirm: purgeText });
          setPurgeText("");
          notify(`已永久删除本工作区的记忆目录：${data.dir}`, "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        } finally {
          setPurgeBusy(false);
        }
      };

      const profileCard = (name) => {
        const meta = PROFILE_META[name];
        const numbers = presets[name] || (name === "custom" ? custom : null);
        const selected = profile === name;
        return h(
          "button",
          {
            key: name,
            type: "button",
            className: "mem-profile",
            "aria-pressed": selected,
            onClick: () => {
              setProfile(name);
              mark();
            },
          },
          selected ? h(Icon, { name: "check", size: 11, className: "mem-profile-check" }) : null,
          h("b", null, meta.label),
          h("em", null, meta.en),
          h("span", null, meta.blurb),
          numbers && name !== "custom"
            ? h("span", { style: { marginTop: 5, fontFamily: "var(--mem-mono)", fontSize: 8 } }, `${numbers.sessionHalfLifeDays}d / ${numbers.topicHalfLifeDays}d · 目录 ${numbers.catalogCap}`)
            : null,
        );
      };

      const numberSummary = [
        ["会话半衰期", `${effective.numbers.sessionHalfLifeDays} d`, `${effective.numbers.sessionCapDays || "∞"} d 上限`],
        ["主题半衰期", `${effective.numbers.topicHalfLifeDays} d`, `${effective.numbers.topicCapDays || "∞"} d 上限`],
        ["常驻目录", `${effective.numbers.catalogCap} 条`, `最近 ${effective.numbers.recentDays} 天`],
        ["阈值", `${effective.numbers.hotThreshold} / ${effective.numbers.warmThreshold}`, "热 / 温"],
        ["召回预算", `${effective.numbers.recallBudgetChars}`, "字符 / 轮"],
      ];

      return h(
        "div",
        { className: "mem-settings-grid" },
        h(
          "div",
          null,
          h(
            "section",
            { className: "mem-form-card" },
            h("div", { className: "mem-kicker" }, "Workspace storage"),
            h("h2", null, "存储位置"),
            h(
              "p",
              null,
              "记忆只属于当前工作区，模型在别的工作区里看不到这里的任何内容。位置改变后立即切换；旧目录的文件不会被搬动或删除。",
            ),
            h(
              "div",
              { className: "mem-field" },
              h("label", null, h("span", null, "记忆存储位置"), h("em", null, "留空 = <workspace>/.memory")),
              h("input", {
                className: "mem-input mem-input--mono",
                value: root,
                placeholder: snapshot.rootDefault,
                spellCheck: false,
                onChange: (event) => {
                  setRoot(event.target.value);
                  mark();
                },
              }),
            ),
            h(
              "div",
              { className: "mem-hint", style: { display: "grid", gap: 3 } },
              h("span", null, `当前生效：${snapshot.root}`),
              h("span", null, `工作区默认：${snapshot.rootDefault}`),
              h("span", null, "相对路径按工作区解析；绝对路径会作为共享基座按工作区分区。"),
            ),
            h(
              "div",
              { className: "mem-note", style: { marginTop: 12 } },
              "模型上下文、自动召回、memory_search 与 memory_read 都只读取当前工作区的记忆卡和页面；契约同样只对当前工作区生效。",
            ),
          ),
          h(
            "section",
            { className: "mem-form-card" },
            h("div", { className: "mem-kicker" }, "Memory profile"),
            h("h2", null, "记忆档案"),
            h("p", null, "档案只调数字，不改变行为。每个工作区独立选择档案，这里的覆盖只作用于当前工作区。"),
            h("div", { className: "mem-profile-grid" }, Object.keys(PROFILE_META).map(profileCard)),
            h(
              "div",
              { className: "mem-field" },
              h("label", null, h("span", null, "此工作区的覆盖"), h("em", null, snapshot.cwd)),
              h(
                "select",
                {
                  className: "mem-input",
                  value: override,
                  onChange: (event) => {
                    setOverride(event.target.value);
                    mark();
                  },
                },
                h("option", { value: "" }, `使用默认 · ${PROFILE_META[profile]?.label || profile}`),
                Object.keys(PROFILE_META).map((name) => h("option", { key: name, value: name }, PROFILE_META[name].label)),
              ),
            ),
            h(
              "div",
              { className: "mem-hint" },
              `当前生效：${PROFILE_META[effective.name]?.label || effective.name}`,
              override ? "（此工作区设置）" : "（默认设置）",
              ` · 会话 ${effective.numbers.sessionHalfLifeDays}d → ${effective.numbers.sessionCapDays || "∞"}d，主题 ${effective.numbers.topicHalfLifeDays}d → ${effective.numbers.topicCapDays || "∞"}d`,
            ),
          ),
          h(
            "section",
            { className: "mem-form-card" },
            h("div", { className: "mem-kicker" }, "Numeric tuning"),
            h("h2", null, "自定义数字"),
            h(
              "p",
              null,
              isCustom
                ? "这些数字只在“自定义”档案下生效。上限填 0 表示不封顶。"
                : "当前没有使用自定义档案；切换到“自定义”后可编辑，数字会保留。",
            ),
            h(
              "div",
              { className: "mem-field-row" },
              NUMBER_FIELDS.map((field) =>
                h(NumberField, {
                  key: field.key,
                  label: field.label,
                  unit: field.unit,
                  value: custom[field.key] ?? presets.standard?.[field.key] ?? 0,
                  onChange: (value) => updateCustom(field.key, value),
                  step: field.step,
                  min: field.min,
                  max: field.max,
                }),
              ),
            ),
            h(
              "div",
              { className: "mem-note" },
              "半衰期决定记忆退场的速度；Touch 会把半衰期翻倍，直到上限。阈值只决定“热 / 温 / 冷”的显示与常驻目录排序，不会删除任何数据。",
            ),
          ),
          h(
            "section",
            { className: "mem-form-card" },
            h("div", { className: "mem-kicker" }, "Compiler route"),
            h("h2", null, "编译模型"),
            h("p", null, "可选。留空时跟随当前会话模型；填错时编译失败会记录日志，不影响对话本身。"),
            h(
              "div",
              { className: "mem-field-row" },
              h(
                "div",
                { className: "mem-field" },
                h("label", null, h("span", null, "Provider"), h("em", null, "可留空")),
                h("input", {
                  className: "mem-input mem-input--mono",
                  value: provider,
                  placeholder: "follow session",
                  onChange: (event) => {
                    setProvider(event.target.value);
                    mark();
                  },
                }),
              ),
              h(
                "div",
                { className: "mem-field" },
                h("label", null, h("span", null, "Model"), h("em", null, "可留空")),
                h("input", {
                  className: "mem-input mem-input--mono",
                  value: model,
                  placeholder: "follow session",
                  onChange: (event) => {
                    setModel(event.target.value);
                    mark();
                  },
                }),
              ),
            ),
            h(
              "div",
              { className: "mem-savebar" },
              h("span", null, dirty ? "有未保存的更改" : "设置与宿主同步"),
              h(
                Button,
                { variant: "primary", icon: "check", onClick: save, disabled: saving || !dirty },
                saving ? "保存中…" : "保存设置",
              ),
            ),
          ),
        ),
        h(
          "aside",
          null,
          h(
            "div",
            { className: "mem-panel", style: { marginBottom: 14 } },
            h("div", { className: "mem-panel-head" }, h("h3", null, "当前生效"), h("span", null, effective.name.toUpperCase())),
            numberSummary.map(([label, value, hint]) =>
              h(
                "div",
                { className: "mem-kv", key: label },
                h("span", null, label),
                h("b", { title: hint }, value),
              ),
            ),
            h(
              "div",
              { className: "mem-kv" },
              h("span", null, "模型可见"),
              h("b", null, "仅当前工作区"),
            ),
            h(
              "div",
              { className: "mem-hint", style: { marginTop: 8 } },
              override ? "覆盖已作用于当前工作区。" : "当前工作区使用默认档案。",
            ),
          ),
          h(
            "div",
            { className: "mem-panel", style: { marginBottom: 14 } },
            h("div", { className: "mem-panel-head" }, h("h3", null, "索引与维护"), h("span", null, `${snapshot.counts.sessions + snapshot.counts.topics} LIVE`)),
            h(
              "div",
              { className: "mem-kv" },
              h("span", null, "记忆目录"),
              h("b", { title: snapshot.root }, snapshot.root),
            ),
            h(
              "div",
              { className: "mem-kv" },
              h("span", null, "结构"),
              h("b", null, "Markdown · 可重建"),
            ),
            h(
              "div",
              { style: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 } },
              h(Button, { size: "sm", icon: "refresh", onClick: reindex, disabled: working === "reindex" }, working === "reindex" ? "重建中…" : "重建索引与日摘要"),
              h(Button, { size: "sm", icon: "spark", onClick: resynthesize, disabled: working === "resynthesize" }, working === "resynthesize" ? "整理中…" : "重新综合主题"),
              h(Button, { size: "sm", icon: "spark", onClick: compile, disabled: working === "compile" || snapshot.live.length === 0 }, working === "compile" ? "编译中…" : "编译活跃会话"),
            ),
            h(
              "div",
              { className: "mem-hint", style: { marginTop: 10 } },
              "索引与日摘要都只是 Markdown 的投影，随时可以从 Session Records 重建。也可以用 /memory repair 或 /memory 命令查看状态。",
            ),
          ),
          h(
            "div",
            { className: "mem-panel", style: { marginBottom: 14 } },
            h(
              "div",
              { className: "mem-panel-head" },
              h("h3", null, "工作区"),
              h("span", null, `${(snapshot.workspaces || []).length} LIVE`),
            ),
            (snapshot.workspaces || []).length === 0
              ? h("div", { className: "mem-hint" }, "没有正在运行的工作区会话。")
              : (snapshot.workspaces || []).slice(0, 8).map((workspace) =>
                  h(
                    "div",
                    { className: "mem-ws-row", key: workspace.cwd, title: `${workspace.cwd}\n${workspace.dir}` },
                    h(
                      "div",
                      { className: "mem-ws-name" },
                      h("b", null, workspaceName(workspace.cwd)),
                      workspace.current ? h("em", null, "当前") : null,
                    ),
                    h("code", { className: "mem-ws-path" }, workspace.dir),
                  ),
                ),
            (snapshot.workspaces || []).length > 8
              ? h("div", { className: "mem-hint", style: { marginTop: 6 } }, `还有 ${(snapshot.workspaces || []).length - 8} 个工作区…`)
              : null,
            h(
              "div",
              { className: "mem-hint", style: { marginTop: 8 } },
              "这里只列出正在运行的会话所在的工作区。每个工作区各有一份独立记忆，互不可见。",
            ),
          ),
          h(
            "div",
            { className: "mem-panel" },
            h("div", { className: "mem-panel-head" }, h("h3", null, "危险操作"), h("span", null, "IRREVERSIBLE")),
            h(
              "p",
              { className: "mem-hint", style: { margin: "0 0 10px" } },
              "删除会移除当前工作区的 Daily / Session / Topic / Inbox / 契约文件，其他工作区不受影响。",
            ),
            h(
              "div",
              { className: "mem-field-row" },
              h(
                "div",
                { className: "mem-field" },
                h("label", null, h("span", null, "输入 PURGE 确认")),
                h("input", {
                  className: "mem-input mem-input--mono",
                  value: purgeText,
                  placeholder: "PURGE",
                  onChange: (event) => setPurgeText(event.target.value),
                }),
              ),
              h(
                Button,
                { variant: "danger", icon: "archive", onClick: purge, disabled: purgeBusy || purgeText !== "PURGE" },
                purgeBusy ? "删除中…" : "永久删除",
              ),
            ),
          ),
        ),
      );
    }
    //#endregion

    //#region search
    function Highlight({ text, query }) {
      const term = String(query || "")
        .split(/\s+/)
        .filter((part) => part.length >= 2)
        .sort((a, b) => b.length - a.length)[0];
      if (!term) return text;
      const at = String(text || "").toLowerCase().indexOf(term.toLowerCase());
      if (at < 0) return text;
      return [
        text.slice(0, at),
        h("mark", { key: "hit" }, text.slice(at, at + term.length)),
        text.slice(at + term.length),
      ];
    }

    function SearchView({ snapshot, query, setQuery, onOpen }) {
      const [state, setState] = useState({ loading: true, results: [], error: "" });
      useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(() => {
          setState((previous) => ({ ...previous, loading: true, error: "" }));
          apiGet("/search", { cwd: snapshot.cwd, q: query }, controller.signal)
            .then((data) => setState({ loading: false, results: data.results || [], error: "" }))
            .catch((error) => {
              if (error.name === "AbortError") return;
              setState({ loading: false, results: [], error: error.message });
            });
        }, 230);
        return () => {
          clearTimeout(timer);
          controller.abort();
        };
      }, [query, snapshot.cwd]);
      return h(
        "div",
        { className: "mem-searchview" },
        h(
          "div",
          { className: "mem-search-meta" },
          h("h2", null, "检索 ", h("q", null, query)),
          h("span", null, state.loading ? "正在翻阅档案…" : `${state.results.length} 条结果`),
          h("span", { className: "mem-hint" }, "仅当前工作区"),
          h("button", { className: "mem-link", type: "button", onClick: () => setQuery("") }, "退出检索"),
        ),
        state.error
          ? h(Empty, { icon: "alert", title: "检索失败", hint: state.error })
          : state.loading && state.results.length === 0
            ? h(Spinner, { label: "正在翻阅档案…" })
            : state.results.length === 0
              ? h(Empty, {
                  icon: "search",
                  title: "没有匹配的记忆",
                  hint: "试试更短的关键词，或直接输入日期，例如 2026-11-28、上周二。",
                })
              : h(
                  "div",
                  null,
                  state.results.map((card) =>
                    h(
                      "button",
                      { className: "mem-result", type: "button", key: card.ref, onClick: () => onOpen(card.ref) },
                      h(
                        "div",
                        { className: "mem-result-top" },
                        h(Tier, { tier: card.state?.pinned ? null : card.tier, pinned: card.state?.pinned }),
                        h("b", null, card.title),
                        h(Chip, null, kindText(card)),
                        h("span", { className: "mem-date", style: { marginLeft: "auto" } }, card.date),
                      ),
                      h("p", null, h(Highlight, { text: card.snippet || card.synopsis || "", query })),
                    ),
                  ),
                ),
      );
    }
    //#endregion

    //#region reader
    function Reader({ initialRef, snapshot, cwd, onClose, onChanged, notify }) {
      const [current, setCurrent] = useState(initialRef);
      const [stack, setStack] = useState([]);
      const [state, setState] = useState({ loading: true, data: null, error: "" });
      const bodyRef = useRef(null);
      const closeRef = useRef(null);
      const closeHandler = useLatest(onClose);

      useEffect(() => {
        const previous = document.activeElement;
        closeRef.current?.focus?.();
        const onKey = (event) => {
          if (event.key === "Escape") closeHandler.current();
        };
        document.addEventListener("keydown", onKey);
        return () => {
          document.removeEventListener("keydown", onKey);
          if (previous && previous.focus) previous.focus();
        };
      }, [closeHandler]);

      useEffect(() => {
        const controller = new AbortController();
        setState({ loading: true, data: null, error: "" });
        apiGet("/page", { ref: current, cwd }, controller.signal)
          .then((data) => {
            setState({ loading: false, data, error: "" });
            if (bodyRef.current) bodyRef.current.scrollTop = 0;
          })
          .catch((error) => {
            if (error.name === "AbortError") return;
            setState({ loading: false, data: null, error: error.message });
          });
        return () => controller.abort();
      }, [current, cwd]);

      const card = state.data?.card || snapshot.cards.find((item) => item.ref === current) || null;
      const navigate = (next) => {
        if (!next || next === current) return;
        setStack((previous) => [...previous, current]);
        setCurrent(next);
      };
      const back = () => {
        setStack((previous) => {
          if (previous.length === 0) return previous;
          const next = previous.slice(0, -1);
          setCurrent(previous[previous.length - 1]);
          return next;
        });
      };

      const pin = async () => {
        if (!card) return;
        try {
          const data = await apiPost("/pin", { cwd, ref: card.ref, pinned: !card.state?.pinned });
          setState((previous) => (previous.data ? { ...previous, data: { ...previous.data, card: data.card } } : previous));
          notify(data.card.state?.pinned ? "已置顶，永不衰减。" : "已取消置顶，重新进入衰减曲线。", "ok");
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        }
      };

      const forget = async () => {
        if (!card) return;
        try {
          await apiPost("/forget", { cwd, ref: card.ref });
          notify("已移出热集；数据和 Markdown 文件都还在磁盘上。", "ok");
          onClose();
          await onChanged();
        } catch (error) {
          notify(error.message, "error");
        }
      };

      const copyRaw = () => {
        const text = state.data?.text || "";
        if (!navigator.clipboard) {
          notify("剪贴板不可用", "error");
          return;
        }
        navigator.clipboard.writeText(text).then(
          () => notify("Markdown 原文已复制", "ok"),
          () => notify("复制失败", "error"),
        );
      };

      return h(
        React.Fragment,
        null,
        h("div", { className: "mem-reader-scrim", onClick: onClose, "aria-hidden": "true" }),
        h(
          "div",
          { className: "mem-reader", role: "dialog", "aria-modal": "true", "aria-label": card?.title || "记忆阅读器" },
          h(
            "div",
            { className: "mem-reader-head" },
            h(
              "div",
              { style: { minWidth: 0, flex: 1 } },
              h(
                "div",
                { className: "mem-kicker" },
                card ? `${kindText(card)} · ${fullDate(card.date)}` : "Memory record",
              ),
              h("h2", null, card?.title || "正在读取…"),
              card
                ? h(
                    "div",
                    { className: "mem-reader-meta" },
                    h(Tier, { tier: card.state?.pinned ? null : card.tier, pinned: card.state?.pinned }),
                    card.kind !== "daily"
                      ? h("span", { className: "mem-date" }, `强度 ${pct(card.strength)}`)
                      : h(Chip, { mono: true }, "DIGEST"),
                    card.sections > 0 ? h(Chip, { mono: true }, `${card.sections} 节` ) : null,
                    card.sessionCount > 0 ? h(Chip, { mono: true }, `${card.sessionCount} 会话`) : null,
                    card.inInbox ? h(Chip, { tone: "brass" }, "待晋升") : null,
                  )
                : null,
            ),
            stack.length > 0
              ? h(Button, { size: "sm", variant: "ghost", onClick: back, "aria-label": "返回上一页" }, "返回")
              : null,
            h("button", { className: "mem-iconbtn", type: "button", onClick: onClose, ref: closeRef, "aria-label": "关闭阅读器" }, h(Icon, { name: "close", size: 16 })),
          ),
          card
            ? h(
                "div",
                { className: "mem-reader-actions" },
                h(
                  Button,
                  { size: "sm", icon: "pin", onClick: pin, disabled: card.kind === "daily" },
                  card.state?.pinned ? "取消置顶" : "置顶",
                ),
                card.kind !== "daily"
                  ? h(ConfirmButton, {
                      label: "移出热集",
                      confirmLabel: "确认移出？",
                      icon: "archive",
                      onConfirm: forget,
                    })
                  : null,
                h(Button, { size: "sm", variant: "ghost", icon: "copy", onClick: copyRaw }, "复制原文"),
                h("span", { className: "mem-hint" }, card.ref),
              )
            : null,
          h(
            "div",
            { className: "mem-reader-body", ref: bodyRef },
            state.loading
              ? h(Spinner, { label: "正在打开记忆页…" })
              : state.error
                ? h(Empty, { icon: "alert", title: "打不开这页记忆", hint: state.error })
                : h(Markdown, { text: state.data?.text ?? "", baseRef: current, onOpenRef: navigate }),
          ),
        ),
      );
    }
    //#endregion

    //#region studio
    const TABS = [
      { id: "overview", label: "概览" },
      { id: "timeline", label: "时间线" },
      { id: "topics", label: "主题" },
      { id: "contracts", label: "契约" },
      { id: "settings", label: "设置" },
    ];

    function workspaceName(cwd) {
      const parts = String(cwd || "").split(/[\\/]/).filter(Boolean);
      return parts[parts.length - 1] || cwd || "当前工作区";
    }

    function Studio({ surface }) {
      const [context, setContext] = useState(null);
      const [snapshot, setSnapshot] = useState(null);
      const [cwd, setCwd] = useState("");
      const [tab, setTab] = useState(surface === "settings" ? "settings" : "overview");
      const [query, setQuery] = useState("");
      const [selectedRef, setSelectedRef] = useState("");
      const [loading, setLoading] = useState(true);
      const [refreshing, setRefreshing] = useState(false);
      const [compiling, setCompiling] = useState(false);
      const [error, setError] = useState("");
      const [toast, setToast] = useState(null);
      const searchRef = useRef(null);
      const generation = useRef(0);
      const snapshotRef = useLatest(snapshot);

      const notify = useCallback((text, tone = "ok") => {
        setToast({ text, tone, id: Date.now() });
      }, []);

      useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 3800);
        return () => clearTimeout(timer);
      }, [toast]);

      useEffect(() => {
        let alive = true;
        const saved = (() => {
          try {
            return localStorage.getItem("dsh-archivist.cwd")
              || localStorage.getItem("dsh-memory.cwd")
              || "";
          } catch {
            return "";
          }
        })();
        apiGet("/context", { cwd: saved })
          .then((data) => {
            if (!alive) return;
            setContext(data);
            setCwd(data.cwd);
            try {
              localStorage.setItem("dsh-archivist.cwd", data.cwd);
            } catch {
              // localStorage may be unavailable in a locked-down renderer.
            }
          })
          .catch((issue) => {
            if (!alive) return;
            setLoading(false);
            setError(issue.message);
          });
        return () => {
          alive = false;
        };
      }, []);

      const loadSnapshot = useCallback(
        async (nextCwd, options = {}) => {
          if (!nextCwd) return;
          const ticket = ++generation.current;
          if (options.initial) setLoading(true);
          else setRefreshing(true);
          try {
            const data = await apiGet("/snapshot", { cwd: nextCwd, refresh: options.force ? "1" : "" });
            if (ticket !== generation.current) return;
            setSnapshot(data);
            setError("");
          } catch (issue) {
            if (ticket !== generation.current) return;
            if (!snapshotRef.current) setError(issue.message);
            else notify(issue.message, "error");
          } finally {
            if (ticket === generation.current) {
              setLoading(false);
              setRefreshing(false);
            }
          }
        },
        [notify, snapshotRef],
      );

      useEffect(() => {
        if (!cwd) return;
        loadSnapshot(cwd, { initial: !snapshotRef.current });
      }, [cwd, loadSnapshot, snapshotRef]);

      useEffect(() => {
        const onKey = (event) => {
          const target = event.target;
          const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
            event.preventDefault();
            searchRef.current?.focus();
            return;
          }
          if (event.key === "/" && !typing) {
            event.preventDefault();
            searchRef.current?.focus();
          }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
      }, []);

      const changeWorkspace = (value) => {
        setCwd(value);
        setQuery("");
        setSelectedRef("");
        try {
          localStorage.setItem("dsh-archivist.cwd", value);
        } catch {
          // ignore
        }
      };

      const refresh = () => loadSnapshot(cwd, { force: true });
      const reloadAfterWrite = () => loadSnapshot(cwd);
      const openRef = (ref) => setSelectedRef(ref);

      const compile = async () => {
        setCompiling(true);
        try {
          const data = await apiPost("/compile", { cwd });
          if (data.compiled === 0) notify(data.message || "当前没有可编译的活跃会话。", "error");
          else notify(`已编译 ${data.compiled} 个活跃会话${data.errors && data.errors.length ? `，${data.errors.length} 个失败` : ""}。`, "ok");
          await loadSnapshot(cwd);
        } catch (issue) {
          notify(issue.message, "error");
        } finally {
          setCompiling(false);
        }
      };

      const promote = async (card) => {
        try {
          await apiPost("/topics/promote", { cwd, ref: card.ref });
          notify(`“${card.title}”已晋升为主题页。`, "ok");
          await loadSnapshot(cwd);
        } catch (issue) {
          notify(issue.message, "error");
          throw issue;
        }
      };

      const counts = snapshot
        ? {
            timeline: snapshot.cards.length,
            topics: snapshot.counts.topics + snapshot.counts.inbox,
            contracts: snapshot.contracts.active.length + snapshot.contracts.proposals.length,
          }
        : {};

      if (error && !snapshot) {
        return h(
          "div",
          { className: cx("mem-host", surface === "settings" && "mem-host--settings") },
          h(
            "div",
            { className: "mem-studio" },
            h(
              "div",
              { className: "mem-page", style: { maxWidth: 560, paddingTop: 80 } },
              h(
                Empty,
                { icon: "alert", title: "记忆面板暂时不可用", hint: error },
              ),
              h(
                "div",
                { style: { display: "flex", justifyContent: "center", marginTop: 14 } },
                h(Button, { variant: "primary", icon: "refresh", onClick: () => window.location.reload() }, "重新载入"),
              ),
            ),
          ),
        );
      }
      if (!context || loading || !snapshot) {
        return h(
          "div",
          { className: cx("mem-host", surface === "settings" && "mem-host--settings") },
          h(
            "div",
            { className: "mem-studio" },
            h(
              "div",
              { className: "mem-page" },
              h(Spinner, { label: "正在打开记忆档案馆…" }),
              h("div", { className: "mem-skeleton", style: { marginTop: 10 } }),
              h("div", { className: "mem-skeleton", style: { marginTop: 8, height: 160 } }),
            ),
          ),
        );
      }

      return h(
        "div",
        { className: cx("mem-host", surface === "settings" && "mem-host--settings") },
        h(
          "div",
          { className: "mem-studio" },
          h(
            "div",
            { className: "mem-shell" },
            h(
              "header",
              { className: "mem-top" },
              h(
                "div",
                { className: "mem-top-in" },
                h(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" } },
                  h(
                    "div",
                    { className: "mem-identity" },
                    h("div", { className: "mem-mark" }, h(Icon, { name: "star", size: 19 })),
                    h(
                      "div",
                      { className: "mem-wordmark" },
                      h("b", null, "记忆档案馆"),
                      h("span", null, "Memory Studio"),
                    ),
                  ),
                  h("div", { className: "mem-top-spacer" }),
                  h(
                    "div",
                    { className: "mem-top-tools" },
                    h(
                      "div",
                      { className: "mem-ws", title: cwd },
                      h(
                        "select",
                        { value: cwd, onChange: (event) => changeWorkspace(event.target.value), "aria-label": "切换工作区" },
                        (context.workspaces || []).map((workspace) =>
                          h("option", { key: workspace.cwd, value: workspace.cwd }, workspaceName(workspace.cwd)),
                        ),
                        !(context.workspaces || []).some((workspace) => workspace.cwd === cwd)
                          ? h("option", { value: cwd }, workspaceName(cwd))
                          : null,
                      ),
                      h(Icon, { name: "chevron", size: 12 }),
                    ),
                    h(
                      "div",
                      { className: "mem-search" },
                      h(Icon, { name: "search", size: 14 }),
                      h("input", {
                        ref: searchRef,
                        value: query,
                        placeholder: "检索记忆，或输入日期",
                        "aria-label": "检索记忆",
                        "data-memory-search": "1",
                        onChange: (event) => setQuery(event.target.value),
                        onKeyDown: (event) => {
                          if (event.key === "Escape") {
                            setQuery("");
                            event.currentTarget.blur();
                          }
                        },
                      }),
                      h("kbd", null, "/"),
                    ),
                    h(
                      "button",
                      { className: "mem-iconbtn", type: "button", onClick: refresh, disabled: refreshing, "aria-label": "刷新索引", title: "刷新索引" },
                      refreshing ? h("i", { className: "mem-spin", style: { width: 13, height: 13 } }) : h(Icon, { name: "refresh", size: 15 }),
                    ),
                    h(
                      "button",
                      { className: "mem-iconbtn mem-iconbtn--line", type: "button", onClick: compile, disabled: compiling || snapshot.live.length === 0, "aria-label": "编译活跃会话", title: "编译活跃会话" },
                      h(Icon, { name: compiling ? "clock" : "spark", size: 15 }),
                    ),
                  ),
                ),
                h(
                  "nav",
                  { className: "mem-tabs", role: "tablist", "aria-label": "记忆视图" },
                  TABS.map((item) =>
                    h(
                      "button",
                      {
                        key: item.id,
                        type: "button",
                        role: "tab",
                        className: "mem-tab",
                        "aria-selected": tab === item.id && !query.trim(),
                        onClick: () => {
                          setTab(item.id);
                          setQuery("");
                        },
                      },
                      item.label,
                      counts[item.id] !== undefined ? h("span", { className: "mem-tab-n" }, counts[item.id]) : null,
                    ),
                  ),
                ),
              ),
            ),
            h(
              "main",
              { className: "mem-page" },
              query.trim()
                ? h(SearchView, { snapshot, query, setQuery, onOpen: openRef })
                : tab === "overview"
                  ? h(Overview, { snapshot, onOpen: openRef, onTab: setTab, onCompile: compile, compiling, onRefresh: refresh, refreshing, notify })
                  : tab === "timeline"
                    ? h(Timeline, { snapshot, onOpen: openRef })
                    : tab === "topics"
                      ? h(Topics, { snapshot, onOpen: openRef, onPromote: promote })
                      : tab === "contracts"
                        ? h(Contracts, { snapshot, onChanged: reloadAfterWrite, notify })
                        : h(Settings, { snapshot, onChanged: reloadAfterWrite, notify }),
            ),
          ),
          selectedRef
            ? h(Reader, {
                initialRef: selectedRef,
                snapshot,
                cwd,
                onClose: () => setSelectedRef(""),
                onChanged: reloadAfterWrite,
                notify,
              })
            : null,
          toast
            ? h(
                "div",
                { className: cx("mem-toast", toast.tone === "error" && "mem-toast--error"), role: "status", "aria-live": "polite" },
                h(Icon, { name: toast.tone === "error" ? "alert" : "check", size: 14 }),
                h("span", null, toast.text),
              )
            : null,
        ),
      );
    }

    function Panel() {
      return h(Studio, { surface: "panel" });
    }

    function SettingsSurface() {
      return h(Studio, { surface: "settings" });
    }

    function MemoryRowIcon(owner = {}) {
      return h(
        "span",
        { style: { display: "grid", placeItems: "center", width: "100%", height: "100%", color: "currentColor" } },
        h(Icon, { name: "star", size: owner.size || 16 }),
      );
    }

    const name = "dsh-archivist";
    const inject = ["slots"];

    function apply(ctx) {
      try {
        ctx.slots.inject("sidebar.panellist", () => {
          const offRow = ctx.slots.register(
            { name: "sidebar.panellist", id: "dsh-archivist", order: 1, label: () => "记忆" },
            MemoryRowIcon,
          );
          const offPanel = ctx.slots.register({ name: "main", key: "dsh-archivist" }, Panel);
          return () => {
            if (typeof offPanel === "function") offPanel();
            if (typeof offRow === "function") offRow();
          };
        });
        ctx.slots.inject("settings.section", () =>
          ctx.slots.register(
            { name: "settings.section", id: "memory", order: 41, label: () => "记忆" },
            SettingsSurface,
          ),
        );
      } catch (error) {
        console.error("[dsh-archivist] 记忆面板挂载失败；对话与记忆功能不受影响。", error);
      }
    }

    exports.name = name;
    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  },
});
    //#endregion
