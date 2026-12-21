/* 统一风格的矢量图标库（全部手绘 SVG） */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const I = {};

  I.logo = `
    <path d="M32 4 55 17v30L32 60 9 47V17z" fill="none" stroke="currentColor" stroke-width="3"/>
    <path d="M32 13 47 21.5v21L32 51 17 42.5v-21z" fill="currentColor" opacity=".13"/>
    <path d="M22 30h20M22 37h13M22 23h9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="44" cy="37" r="4" class="ia" fill="currentColor"/>
    <path d="M24 44 34 32l7 6 6-9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/>`;

  I.compute = `
    <rect x="18" y="18" width="28" height="28" rx="5" fill="none" stroke="currentColor" stroke-width="3"/>
    <rect x="25" y="25" width="14" height="14" rx="2" class="ia" fill="currentColor"/>
    <path d="M24 10v8M32 10v8M40 10v8M24 46v8M32 46v8M40 46v8M10 24h8M10 32h8M10 40h8M46 24h8M46 32h8M46 40h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`;

  I.intel = `
    <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cx="32" cy="32" r="12" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/>
    <path d="M32 10a22 22 0 0 1 19 11" stroke="currentColor" stroke-width="3" fill="none"/>
    <path d="M32 32 46 21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="4" class="ia" fill="currentColor"/>
    <circle cx="45" cy="38" r="2.5" class="ia" fill="currentColor"/>`;

  I.integrity = `
    <path d="M32 7 52 15v16c0 12-8 20-20 26C20 51 12 43 12 31V15z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <path d="M32 18 41 22v9c0 7-4 12-9 15-5-3-9-8-9-15v-9z" class="ia" fill="currentColor" opacity=".9"/>
    <path d="M32 25v11M26.5 30.5h11" stroke="#08111f" stroke-width="3" stroke-linecap="round"/>`;

  I.wave = `
    <path d="M6 34h10l5-14 8 26 7-34 8 28 5-10h9" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="57" cy="30" r="3" class="ia" fill="currentColor"/>`;

  I.pause = `<rect x="17" y="12" width="10" height="40" rx="3" fill="currentColor"/><rect x="37" y="12" width="10" height="40" rx="3" fill="currentColor"/>`;
  I.play = `<path d="M20 11 53 32 20 53z" fill="currentColor"/>`;
  I.speed = `<path d="M9 14 29 32 9 50zM32 14 52 32 32 50z" fill="currentColor"/>`;
  I.menu = `<path d="M12 18h40M12 32h40M12 46h40" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`;
  I.volume = `
    <path d="M10 25h10l12-10v34L20 39H10z" fill="currentColor"/>
    <path d="M39 23c5 5 5 13 0 18M46 16c9 9 9 23 0 32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`;
  I.mute = `
    <path d="M10 25h10l12-10v34L20 39H10z" fill="currentColor"/>
    <path d="m40 24 14 16M54 24 40 40" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`;
  I.reset = `
    <path d="M14 32a18 18 0 1 0 5-13" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M12 11v11h11" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="4" class="ia" fill="currentColor"/>`;
  I.close = `<path d="M14 14 50 50M50 14 14 50" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>`;
  I.check = `<path d="m11 33 13 13 29-29" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  I.cancel = `<circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M22 22 42 42M42 22 22 42" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`;
  I.upgrade = `
    <path d="M32 8 54 32H42v20H22V32H10z" fill="currentColor"/>
    <path d="M22 44h20" stroke="#08111f" stroke-width="4" stroke-linecap="round"/>`;
  I.sell = `
    <path d="M12 20h40l-4 34H16z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M22 20V14a10 10 0 0 1 20 0v6M25 31l14 14M39 31 25 45" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`;
  I.shield = `
    <path d="M32 7 53 15v17c0 12-8 20-21 26C19 52 11 44 11 32V15z" fill="currentColor" opacity=".18"/>
    <path d="M32 7 53 15v17c0 12-8 20-21 26C19 52 11 44 11 32V15z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M32 19 42 23v10c0 7-4 11-10 14-6-3-10-7-10-14V23z" class="ia" fill="currentColor"/>`;
  I.trap = `
    <circle cx="32" cy="32" r="20" fill="none" stroke="currentColor" stroke-width="3.5"/>
    <path d="M12 32h40M32 12v40M18 18l28 28M46 18 18 46" stroke="currentColor" stroke-width="2.5" opacity=".75"/>
    <circle cx="32" cy="32" r="7" class="ia" fill="currentColor"/>`;
  I.lock = `
    <rect x="15" y="28" width="34" height="27" rx="6" fill="none" stroke="currentColor" stroke-width="3.5"/>
    <path d="M22 28v-8a10 10 0 0 1 20 0v8" fill="none" stroke="currentColor" stroke-width="3.5"/>
    <path d="M32 38v8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <circle cx="32" cy="37" r="4" class="ia" fill="currentColor"/>`;
  I.eye = `
    <path d="M5 32c8-13 17-19 27-19s19 6 27 19c-8 13-17 19-27 19S13 45 5 32z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="9" class="ia" fill="currentColor"/>
    <circle cx="32" cy="32" r="3.5" fill="#08111f"/>
    <path d="M14 16 9 9M50 16l5-7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`;
  I.block = `
    <path d="M10 14h44v12H42v12H22V26H10z" fill="currentColor" opacity=".85"/>
    <path d="M10 26h12v12h20V26h12M22 38v14h20V38" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`;
  I.cooldown = `
    <circle cx="32" cy="34" r="20" fill="none" stroke="currentColor" stroke-width="3.5" stroke-dasharray="8 6"/>
    <path d="M32 22v13l9 6" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M23 8h18M32 8v6" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`;
  I.slow = `
    <path d="M8 20h26M8 32h18M8 44h22" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>
    <path d="m42 16 12 16-12 16M52 32H32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" class="ia"/>`;

  /* ---------------- TOWERS ---------------- */
  I.firewall = `
    <path d="M32 5 55 18v28L32 59 9 46V18z" fill="currentColor" opacity=".1"/>
    <path d="M14 40h36v12H14zM16 28h32v12H16zM20 16h24v12H20z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <path d="M14 46h10M32 46h18M16 34h12M36 34h12M20 22h10M38 22h6" stroke="currentColor" stroke-width="2.5"/>
    <path d="M32 22c7 0 12 5 12 12 0 8-6 12-12 15-6-3-12-7-12-15 0-7 5-12 12-12z" class="ia" fill="currentColor" opacity=".9"/>
    <path d="M32 29c3 0 5 2 5 5 0 4-3 6-5 8-2-2-5-4-5-8 0-3 2-5 5-5z" fill="#fff" opacity=".8"/>`;

  I.honeypot = `
    <path d="M18 24h28l-4 25a7 7 0 0 1-7 6h-6a7 7 0 0 1-7-6z" fill="currentColor" opacity=".18"/>
    <path d="M18 24h28l-4 25a7 7 0 0 1-7 6h-6a7 7 0 0 1-7-6zM22 24c0-7 4-11 10-11s10 4 10 11" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M32 8v7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="38" r="6" class="ia" fill="currentColor"/>
    <path d="M12 19c6-9 34-9 40 0M8 12c10-13 38-13 48 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".65"/>`;

  I.gateway = `
    <path d="M12 52V17l10-6v41zM42 52V11l10 6v35z" fill="currentColor" opacity=".2"/>
    <path d="M12 52V17l10-6v41M42 52V11l10 6v35" fill="none" stroke="currentColor" stroke-width="3.3" stroke-linejoin="round"/>
    <path d="M25 26h14M25 34h14M25 42h14" stroke="currentColor" stroke-width="2.5" stroke-dasharray="2 5" stroke-linecap="round"/>
    <path d="M22 32h20" stroke="currentColor" stroke-width="3.5" class="ia" stroke-linecap="round"/>
    <circle cx="17" cy="29" r="2.2" fill="currentColor"/><circle cx="17" cy="42" r="2.2" fill="currentColor"/>
    <circle cx="47" cy="26" r="2.2" fill="currentColor"/><circle cx="47" cy="41" r="2.2" fill="currentColor"/>`;

  I.interceptor = `
    <circle cx="26" cy="35" r="13" fill="currentColor" opacity=".13"/>
    <circle cx="26" cy="35" r="13" fill="none" stroke="currentColor" stroke-width="3"/>
    <path d="M26 35 53 17M44 15l10 2-2 10" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M26 35 12 30M26 35l-9 9" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="26" cy="35" r="5" class="ia" fill="currentColor"/>
    <circle cx="26" cy="35" r="2" fill="#fff" opacity=".8"/>
    <path d="M36 26 44 31M32 43l9 4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>`;

  I.sandbox = `
    <path d="M32 6 53 18v28L32 58 11 46V18z" fill="currentColor" opacity=".12"/>
    <path d="M32 6 53 18v28L32 58 11 46V18z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 4"/>
    <path d="M32 21 42 27v10l-10 6-10-6V27z" class="ia" fill="currentColor" opacity=".9"/>
    <circle cx="32" cy="32" r="4" fill="#fff" opacity=".85"/>
    <path d="M32 6v10M53 18 45 23M11 18l8 5M32 58V46" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`;

  I.repair = `
    <circle cx="32" cy="32" r="23" fill="currentColor" opacity=".1"/>
    <circle cx="32" cy="32" r="23" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="7 5"/>
    <path d="M27 15h10v12h12v10H37v12H27V37H15V27h12z" class="ia" fill="currentColor"/>
    <path d="M32 25v14M25 32h14" stroke="#08111f" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2" opacity=".35"/>`;

  /* ---------------- ENEMIES ---------------- */
  I.worm = `
    <path d="M9 40c5-11 11-11 15-3s10 8 15-2 11-9 16 0" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/>
    <path d="M9 40c5-11 11-11 15-3s10 8 15-2 11-9 16 0" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".22"/>
    <circle cx="49" cy="27" r="10" class="ia" fill="currentColor"/>
    <circle cx="52" cy="25" r="3" fill="#14040a"/>
    <path d="m58 19 5-5M60 34l6 2" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M22 26v9M34 34v8" stroke="currentColor" stroke-width="2" opacity=".55"/>`;

  I.flood = `
    <circle cx="22" cy="37" r="13" fill="currentColor" opacity=".8"/>
    <circle cx="41" cy="29" r="14" fill="currentColor" opacity=".65"/>
    <circle cx="38" cy="45" r="11" fill="currentColor" opacity=".9"/>
    <path d="M14 22c5-6 12-7 18-4M34 12c7 0 13 4 16 10M48 43c5 0 9-3 11-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".65"/>
    <circle cx="22" cy="36" r="3" class="ia" fill="currentColor"/><circle cx="41" cy="28" r="3" class="ia" fill="currentColor"/><circle cx="38" cy="45" r="2.5" class="ia" fill="currentColor"/>
    <path d="M6 51c10 6 30 8 50 1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".45"/>`;

  I.trojan = `
    <path d="M12 28 32 17l20 11v22H12z" fill="currentColor" opacity=".2"/>
    <path d="M12 28 32 17l20 11v22H12zM32 17v11M12 28l20 11 20-11M32 39v11" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <path d="M32 18c4-8 12-9 16-4-3 4-8 6-13 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="ia"/>
    <circle cx="27" cy="40" r="2" class="ia" fill="currentColor"/><path d="M23 46h10" stroke="currentColor" stroke-width="2" opacity=".6"/>`;

  I.ransomware = `
    <path d="M18 54c0-12 6-18 14-18s14 6 14 18z" fill="currentColor" opacity=".35"/>
    <path d="M18 54c0-12 6-18 14-18s14 6 14 18M26 36v-7a6 6 0 0 1 12 0v7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="25" y="30" width="14" height="12" rx="3" class="ia" fill="currentColor"/>
    <circle cx="32" cy="35" r="2.4" fill="#14040a"/><path d="M32 36v3" stroke="#14040a" stroke-width="2"/>
    <path d="M50 18c4 4 4 10 0 14M55 12c8 8 8 20 0 28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".55"/>`;

  I.hotspot = `
    <path d="M15 24c10-10 24-10 34 0M21 31c7-7 15-7 22 0M27 37c3-3 7-3 10 0" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="32" cy="45" r="4" class="ia" fill="currentColor"/>
    <path d="M11 21 3 15M53 21l8-6M14 49 5 53M50 49l9 4" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    <path d="M17 48c7 7 23 7 30 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" opacity=".45"/>`;

  I.packer = `
    <path d="M32 6 53 18v27L32 58 11 45V18z" fill="currentColor" opacity=".25"/>
    <path d="M32 6 53 18v27L32 58 11 45V18z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M32 19 43 25v13l-11 6-11-6V25z" fill="none" stroke="currentColor" stroke-width="3" class="ia"/>
    <path d="M11 35 3 38M53 35l8 3M20 55l-3 6M44 55l3 6" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="31" r="4" class="ia" fill="currentColor"/>`;

  I.boss_wankui = `
    <circle cx="32" cy="30" r="17" fill="currentColor" opacity=".35"/>
    <circle cx="32" cy="30" r="17" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cx="32" cy="12" r="6" fill="currentColor"/><circle cx="14" cy="30" r="5" fill="currentColor"/><circle cx="50" cy="30" r="5" fill="currentColor"/>
    <path d="M25 25c0 5 14 5 14 0M25 35c3 6 11 6 14 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="ia"/>
    <circle cx="26" cy="27" r="2.3" class="ia" fill="currentColor"/><circle cx="38" cy="27" r="2.3" class="ia" fill="currentColor"/>
    <path d="M18 45c-6 7-8 11-8 15M46 45c6 7 8 11 8 15M32 47v13" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M14 30 7 24M50 30l7-6M32 12V5" stroke="currentColor" stroke-width="2" opacity=".6"/>`;

  I.boss_shenlou = `
    <path d="M6 34c10-18 42-18 52 0-8 8-16 12-26 12S14 42 6 34z" fill="currentColor" opacity=".22"/>
    <path d="M6 34c10-18 42-18 52 0-8 8-16 12-26 12S14 42 6 34z" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cx="32" cy="33" r="9" class="ia" fill="currentColor"/>
    <circle cx="32" cy="33" r="4" fill="#0b0418"/>
    <path d="M10 22 2 14M54 22l8-8M18 46l-7 9M46 46l7 9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <path d="M20 18c8-6 16-6 24 0" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 4"/>`;
  I.boss_zheying = `
    <path d="M32 5 48 16v32L32 59 16 48V16z" fill="currentColor" opacity=".25"/>
    <path d="M32 5 48 16v32L32 59 16 48V16z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
    <path d="M24 20c0 6 8 6 8 0v8c0 6-8 6-8 0zM40 20c0 6-8 6-8 0v8c0 6 8 6 8 0z" fill="none" stroke="currentColor" stroke-width="2.8" class="ia" stroke-linejoin="round"/>
    <path d="M26 40h12M28 46h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="15" r="3" class="ia" fill="currentColor"/>
    <path d="M32 50v8M21 53l-5 6M43 53l5 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`;

  /* ---------------- ITEMS ---------------- */
  I.isolator = `
    <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="9 5"/>
    <path d="M20 32h24M32 20v24" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="9" class="ia" fill="currentColor"/>
    <path d="M32 32 48 16M41 16h7v7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  I.downgrade = `
    <path d="M32 7v34M21 30l11 12 11-12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M9 50h10V40h10M35 50h10V40h10" fill="none" stroke="currentColor" stroke-width="3" class="ia" stroke-linejoin="round"/>
    <circle cx="32" cy="8" r="3" fill="currentColor"/>`;
  I.backup = `
    <path d="M51 26A21 21 0 1 0 48 44" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M52 11v15H37" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M32 20 43 27v12l-11 6-11-6V27z" class="ia" fill="currentColor" opacity=".9"/>
    <path d="M27 32h10M32 27v10" stroke="#08111f" stroke-width="2.5" stroke-linecap="round"/>`;

  /* ---------------- TERRAIN / STATUS ---------------- */
  I.lane = `<path d="M8 24h48v16H8z" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M14 32h8M28 32h8M42 32h8" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" class="ia"/>`;
  I.platform = `<path d="M32 8 55 21v22L32 56 9 43V21z" fill="currentColor" opacity=".15"/><path d="M32 8 55 21v22L32 56 9 43V21zM32 31 55 21M32 31 9 21M32 31v25" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`;
  I.node = `<circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="3.5"/><circle cx="32" cy="32" r="10" fill="none" stroke="currentColor" stroke-width="2" opacity=".6"/><path d="M32 6v10M32 48v10M6 32h10M48 32h10M13 13l7 7M44 44l7 7M51 13l-7 7M20 44l-7 7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="32" r="5" class="ia" fill="currentColor"/>`;
  I.old = `<path d="M8 24h48v16H8z" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M12 40c6-10 12-10 18 0s12 10 20 0M12 24c6 10 12 10 18 0s12-10 20 0" fill="none" stroke="currentColor" stroke-width="2.4" class="ia"/>`;
  I.obstacle = `<path d="M10 50V26l14-10 12 8 18-10v36z" fill="currentColor" opacity=".25"/><path d="M10 50V26l14-10 12 8 18-10v36zM24 16v34M36 24v26" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>`;
  I.entrance = `<path d="M12 54V26a20 20 0 0 1 40 0v28" fill="none" stroke="currentColor" stroke-width="3.8"/><path d="M22 54V28a10 10 0 0 1 20 0v26" fill="none" stroke="currentColor" stroke-width="2.5" class="ia"/><path d="M32 32v16M25 41l7 8 7-8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  I.exit = `<path d="M32 6 54 18v24L32 58 10 42V18z" fill="currentColor" opacity=".18"/><path d="M32 6 54 18v24L32 58 10 42V18z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M32 18 43 24v12l-11 6-11-6V24z" class="ia" fill="currentColor"/><path d="M32 27v8M28 31h8" stroke="#08111f" stroke-width="3" stroke-linecap="round"/>`;
  I.hint = `<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M32 19v28M19 32h28" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`;
  I.cursor = `<path d="M9 6 52 30 34 35 24 54z" fill="currentColor" stroke="#06101e" stroke-width="3" stroke-linejoin="round"/>`;
  I.bug = `<circle cx="32" cy="32" r="14" fill="currentColor" opacity=".3"/><circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" stroke-width="3"/><path d="M32 18V8M22 16l-5-8M42 16l5-8M18 32H7M46 32h11M20 44l-8 7M44 44l8 7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="30" r="4" class="ia" fill="currentColor"/>`;
  I.radar = `<circle cx="32" cy="32" r="23" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="32" r="13" fill="none" stroke="currentColor" stroke-width="2" opacity=".5"/><path d="M32 32 49 17M32 32v23" stroke="currentColor" stroke-width="3" stroke-linecap="round" class="ia"/><circle cx="22" cy="24" r="2.5" fill="currentColor"/><circle cx="40" cy="42" r="2.5" fill="currentColor"/>`;
  I.book = `<path d="M8 12c8-3 16-3 24 2 8-5 16-5 24-2v40c-8-3-16-3-24 2-8-5-16-5-24-2z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 14v40M15 22c4-1 7-1 11 1M15 30c4-1 7-1 11 1M38 23c4-2 7-2 11-1M38 31c4-2 7-2 11-1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`;
  I.film = `<rect x="8" y="12" width="48" height="40" rx="6" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M26 22 43 32 26 42z" class="ia" fill="currentColor"/><path d="M15 12v40M49 12v40" stroke="currentColor" stroke-width="2" stroke-dasharray="4 5" opacity=".6"/>`;
  I.settings = `<circle cx="32" cy="32" r="9" fill="none" stroke="currentColor" stroke-width="3.5"/><path d="M32 7v8M32 49v8M7 32h8M49 32h8M14 14l6 6M44 44l6 6M50 14l-6 6M20 44l-6 6" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>`;
  I.camera = `<path d="M7 20h12l4-7h18l4 7h12v33H7z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><circle cx="32" cy="36" r="10" fill="none" stroke="currentColor" stroke-width="3.2"/><circle cx="32" cy="36" r="4" class="ia" fill="currentColor"/>`;
  I.alert = `<path d="M32 7 58 52H6z" fill="currentColor" opacity=".16"/><path d="M32 7 58 52H6z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M32 23v15" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="45" r="2.6" class="ia" fill="currentColor"/>`;
  I.boss = `<path d="M32 6 50 16v20c0 11-8 19-18 25-10-6-18-14-18-25V16z" fill="currentColor" opacity=".18"/><path d="M32 6 50 16v20c0 11-8 19-18 25-10-6-18-14-18-25V16z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><path d="M22 27c0-6 20-6 20 0 0 8-10 14-10 18 0-4-10-10-10-18z" class="ia" fill="currentColor"/><circle cx="27" cy="28" r="2.4" fill="#14040a"/><circle cx="37" cy="28" r="2.4" fill="#14040a"/><path d="M26 40h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`;
  I.skill = `<path d="M32 5 38 23 56 22 42 34 49 52 32 41 15 52 22 34 8 22 26 23z" fill="currentColor" opacity=".2"/><path d="M32 5 38 23 56 22 42 34 49 52 32 41 15 52 22 34 8 22 26 23z" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><circle cx="32" cy="31" r="5" class="ia" fill="currentColor"/>`;

  CG.ICONS = I;
  CG.icon = function (name, cls) {
    const inner = I[name] || I.hint;
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 64 64" aria-hidden="true">' + inner + '</svg>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
