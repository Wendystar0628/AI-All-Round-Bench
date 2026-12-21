/* 动态路由塔防 · 界面图标（自绘 SVG） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};
  function svg(body, vb) { return '<svg viewBox="' + (vb || '0 0 48 48') + '" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>'; }
  var P = {
    firewall: '<path d="M24 4 42 10v14c0 10-8 17-18 20C14 41 6 34 6 24V10z" fill="rgba(255,125,74,.18)"/><path d="M10 18h28M10 26h28M18 10v8M30 10v8M24 18v8M16 26v9M32 26v9"/>',
    honeypot: '<path d="M15 18h18l3 7v11a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6V25z" fill="rgba(255,194,62,.2)"/><path d="M13 18h22M17 18v-5h14v5"/><path d="M31 8v-3"/><circle cx="31" cy="4" r="1.6" fill="currentColor"/><path d="M16 30c4-3 12 3 16 0"/>',
    gate: '<path d="M8 42V12h6v30M34 42V12h6v30" fill="rgba(111,208,255,.16)"/><path d="M14 16h20v22H14z"/><path d="M24 16v22M14 23h20M14 31h20"/><path d="M8 12h6M34 12h6"/>',
    interceptor: '<circle cx="20" cy="30" r="10" fill="rgba(88,230,255,.16)"/><path d="M26 24 41 9M36 8l5 5"/><circle cx="20" cy="30" r="3"/><path d="M20 16v6M20 38v6M6 30h6M30 30h6" stroke-width="1.8"/>',
    sandbox: '<path d="M24 5 41 14v20L24 43 7 34V14z" fill="rgba(185,140,255,.16)"/><path d="M7 14l17 9 17-9M24 23v20"/><path d="M12 24l12 6 12-6" stroke-dasharray="3 3"/><circle cx="24" cy="14" r="2.4" fill="currentColor"/>',
    repair: '<circle cx="24" cy="24" r="17" fill="rgba(93,255,156,.14)"/><path d="M24 13v22M13 24h22" stroke-width="5"/><path d="M24 4v4M24 40v4M4 24h4M40 24h4" stroke-width="1.8"/>',
    isolator: '<path d="M24 5 40 14v20L24 43 8 34V14z" fill="rgba(255,90,74,.16)"/><rect x="16" y="22" width="16" height="12" rx="2"/><path d="M19 22v-4a5 5 0 0 1 10 0v4"/><path d="M24 27v3"/>',
    downgrade: '<path d="M6 14h36M6 34h36" stroke-width="1.8" stroke-dasharray="4 4"/><path d="M24 6v22M15 20l9 9 9-9" stroke-width="3"/><rect x="12" y="36" width="24" height="7" rx="2" fill="rgba(255,165,62,.25)"/>',
    restore: '<path d="M38 24a14 14 0 1 1-5-10.7"/><path d="M34 4v10H24"/><path d="M24 17v12M18 23h12" stroke-width="3"/>',
    worm: '<path d="M8 30c4-8 8 8 12 0s8 8 12 0 6-6 8-3" stroke-width="5"/><circle cx="40" cy="25" r="5" fill="rgba(255,90,110,.3)"/><path d="M44 22l3-3M44 28l3 3"/>',
    flood: '<circle cx="24" cy="24" r="7" fill="rgba(255,154,60,.4)"/><circle cx="12" cy="16" r="4"/><circle cx="36" cy="14" r="3.5"/><circle cx="38" cy="32" r="4.5"/><circle cx="13" cy="34" r="3.5"/><circle cx="25" cy="8" r="2.5"/><circle cx="24" cy="41" r="2.8"/>',
    trojan: '<path d="M8 18 24 10l16 8v16l-16 8-16-8z" fill="rgba(157,255,106,.16)"/><path d="M8 18l16 8 16-8M24 26v16"/><path d="M17 22l7 3.5 7-3.5" stroke-width="1.6"/><circle cx="24" cy="14" r="1.6" fill="currentColor"/>',
    ransom: '<rect x="11" y="21" width="26" height="20" rx="3" fill="rgba(255,79,216,.18)"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/><circle cx="24" cy="29" r="2.6" fill="currentColor"/><path d="M24 31v5"/>',
    hotspot: '<circle cx="24" cy="34" r="3.4" fill="currentColor"/><path d="M15 28a13 13 0 0 1 18 0"/><path d="M9 21a21 21 0 0 1 30 0"/><path d="M3 14a29 29 0 0 1 42 0" stroke-dasharray="3 4"/>',
    packer: '<path d="M24 6 40 15v18L24 42 8 33V15z" fill="rgba(255,215,106,.2)"/><path d="M24 6v12M8 15l16 9 16-9M24 24v18"/><path d="M16 20l8 4 8-4" stroke-width="1.6"/>',
    wankui: '<path d="M10 8h28M14 8v10M24 8v16M34 8v10"/><path d="M14 18l-4 8h8zM34 18l-4 8h8zM24 24l-5 10h10z" fill="rgba(255,90,74,.3)"/><circle cx="24" cy="40" r="3.4" fill="currentColor"/>',
    shenlou: '<path d="M24 4 34 22 24 44 14 22z" fill="rgba(143,140,255,.25)"/><ellipse cx="24" cy="22" rx="18" ry="7"/><ellipse cx="24" cy="22" rx="18" ry="7" transform="rotate(60 24 22)"/><ellipse cx="24" cy="22" rx="18" ry="7" transform="rotate(-60 24 22)"/>',
    zheying: '<path d="M6 24 30 10l12 14-12 14z" fill="rgba(192,140,255,.22)"/><path d="M30 10v28"/><path d="M12 24h10" stroke-width="3"/><path d="M34 20h6M34 28h6" stroke-width="1.6"/>',
    compute: '<rect x="12" y="12" width="24" height="24" rx="3" fill="rgba(63,227,255,.18)"/><rect x="19" y="19" width="10" height="10"/><path d="M18 6v6M24 6v6M30 6v6M18 36v6M24 36v6M30 36v6M6 18h6M6 24h6M6 30h6M36 18h6M36 24h6M36 30h6" stroke-width="1.8"/>',
    intel: '<path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z" fill="rgba(185,140,255,.16)"/><circle cx="24" cy="24" r="6"/><circle cx="24" cy="24" r="1.8" fill="currentColor"/>',
    integrity: '<path d="M24 4 42 10v14c0 10-8 17-18 20C14 41 6 34 6 24V10z" fill="rgba(125,255,176,.16)"/><path d="M24 14v20M14 24h20" stroke-width="3.2"/>',
    pause: '<rect x="13" y="10" width="7" height="28" rx="1.5" fill="currentColor"/><rect x="28" y="10" width="7" height="28" rx="1.5" fill="currentColor"/>',
    play: '<path d="M15 9 38 24 15 39z" fill="currentColor"/>',
    view: '<path d="M24 8a16 16 0 1 0 16 16"/><path d="M40 4v10H30"/><circle cx="24" cy="24" r="3" fill="currentColor"/>',
    book: '<path d="M8 10c6-3 12-3 16 1 4-4 10-4 16-1v27c-6-3-12-3-16 1-4-4-10-4-16-1z" fill="rgba(63,227,255,.12)"/><path d="M24 11v27"/>',
    sound: '<path d="M8 19h8l10-8v26l-10-8H8z" fill="rgba(63,227,255,.16)"/><path d="M32 17a10 10 0 0 1 0 14M37 11a17 17 0 0 1 0 26"/>',
    mute: '<path d="M8 19h8l10-8v26l-10-8H8z"/><path d="M33 18l9 12M42 18l-9 12"/>',
    menu: '<path d="M8 12h32M8 24h32M8 36h32" stroke-width="3.4"/>',
    lock: '<rect x="11" y="21" width="26" height="19" rx="3" fill="rgba(255,59,90,.25)"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/>',
    eye: '<path d="M4 24s7-12 20-12 20 12 20 12-7 12-20 12S4 24 4 24z"/><circle cx="24" cy="24" r="6" fill="currentColor"/>',
    shield: '<path d="M24 4 42 10v14c0 10-8 17-18 20C14 41 6 34 6 24V10z" fill="rgba(127,232,255,.25)"/>',
    slow: '<circle cx="24" cy="24" r="16"/><path d="M24 13v11l8 5"/>',
    trap: '<path d="M10 40V16a14 14 0 0 1 28 0v24"/><path d="M17 40V18M24 40V12M31 40V18M8 32h32"/>',
    jam: '<path d="M26 4 10 27h12l-2 17 18-25H26z" fill="rgba(185,140,255,.25)"/>',
    clock: '<circle cx="24" cy="24" r="17"/><path d="M24 12v12l9 6"/>',
    wave: '<path d="M4 18c5-8 9 8 14 0s9 8 14 0 9 8 12 0"/><path d="M4 32c5-8 9 8 14 0s9 8 14 0 9 8 12 0"/>',
    route: '<circle cx="9" cy="38" r="5"/><circle cx="39" cy="10" r="5"/><path d="M14 38h14a8 8 0 0 0 8-8V10" stroke-dasharray="4 4"/>',
    close: '<path d="M12 12l24 24M36 12 12 36" stroke-width="3.4"/>',
    cursor: '<path d="M4 3l15 34 5-14 14-5z" fill="#fff" stroke="#061018" stroke-width="2"/>'
  };
  TD.Icons = {};
  Object.keys(P).forEach(function (k) { TD.Icons[k] = svg(P[k]); });
  TD.icon = function (name, cls) { return '<span class="ic ' + (cls || '') + '">' + (TD.Icons[name] || '') + '</span>'; };
})(window);
