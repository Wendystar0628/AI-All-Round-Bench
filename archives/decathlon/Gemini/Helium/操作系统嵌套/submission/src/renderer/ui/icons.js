// Bespoke unified SVG icon family for Nested OS (zero copied Windows icons).

const ICON_SVG = {
  logo: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none">
    <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#3B6CF6"/>
    <rect x="6" y="6" width="12" height="12" rx="3" fill="#FFFFFF" fill-opacity="0.92"/>
    <rect x="9" y="9" width="6" height="6" rx="1.6" fill="#7C3AED"/>
  </svg>`,

  files: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <path d="M3 8.5C3 6.84 4.34 5.5 6 5.5H10.6L13 8H22C23.66 8 25 9.34 25 11V20C25 21.66 23.66 23 22 23H6C4.34 23 3 21.66 3 20V8.5Z" fill="#F59E0B"/>
    <path d="M3 11.5C3 10.4 3.9 9.5 5 9.5H23C24.1 9.5 25 10.4 25 11.5V20C25 21.66 23.66 23 22 23H6C4.34 23 3 21.66 3 20V11.5Z" fill="#FBBF24"/>
    <rect x="6" y="13" width="10" height="2" rx="1" fill="#FFFBEB" fill-opacity="0.75"/>
  </svg>`,

  spreadsheet: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="3" y="4" width="22" height="20" rx="4" fill="#0D9488"/>
    <rect x="6" y="7.5" width="16" height="3.5" rx="1" fill="#CCFBF1"/>
    <rect x="6" y="13" width="7" height="3.5" rx="1" fill="#FFFFFF" fill-opacity="0.9"/>
    <rect x="15" y="13" width="7" height="3.5" rx="1" fill="#FFFFFF" fill-opacity="0.65"/>
    <rect x="6" y="18.2" width="7" height="3.2" rx="1" fill="#FFFFFF" fill-opacity="0.65"/>
    <rect x="15" y="18.2" width="7" height="3.2" rx="1" fill="#FDE68A"/>
  </svg>`,

  browser: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <circle cx="14" cy="14" r="11" fill="#2563EB"/>
    <ellipse cx="14" cy="14" rx="5.2" ry="10.2" stroke="#DBEAFE" stroke-width="1.6"/>
    <path d="M4 14H24M5.8 9.2H22.2M5.8 18.8H22.2" stroke="#DBEAFE" stroke-width="1.4"/>
    <circle cx="19.5" cy="8.5" r="3" fill="#FBBF24"/>
  </svg>`,

  widgets: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="3.5" y="3.5" width="9.5" height="9.5" rx="2.8" fill="#6366F1"/>
    <rect x="15" y="3.5" width="9.5" height="9.5" rx="2.8" fill="#06B6D4"/>
    <rect x="3.5" y="15" width="9.5" height="9.5" rx="2.8" fill="#F59E0B"/>
    <rect x="15" y="15" width="9.5" height="9.5" rx="2.8" fill="#EC4899"/>
  </svg>`,

  editor: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="4" y="3" width="20" height="22" rx="4" fill="#1E293B"/>
    <path d="M10.5 11L7.5 14L10.5 17" stroke="#38BDF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M17.5 11L20.5 14L17.5 17" stroke="#A78BFA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M15.2 9.5L12.8 18.5" stroke="#FBBF24" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`,

  tasks: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="3" y="4" width="22" height="20" rx="4" fill="#0F172A"/>
    <path d="M5.5 16H9.2L11.5 9.5L15 19.5L17.8 13L19.8 16H22.5" stroke="#2DD4BF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="20.5" cy="8.5" r="2" fill="#F59E0B"/>
  </svg>`,

  settings: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <circle cx="14" cy="14" r="10.5" fill="#475569"/>
    <circle cx="14" cy="14" r="5" fill="#E2E8F0"/>
    <circle cx="14" cy="14" r="2.4" fill="#3B6CF6"/>
    <path d="M14 2.5V5.5M14 22.5V25.5M2.5 14H5.5M22.5 14H25.5M5.9 5.9L8 8M20 20L22.1 22.1M22.1 5.9L20 8M8 20L5.9 22.1" stroke="#F8FAFC" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  subsystem: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="2.5" y="3.5" width="23" height="21" rx="4.5" fill="#0D9488"/>
    <rect x="6" y="7" width="16" height="14" rx="3" fill="#134E4A"/>
    <rect x="9" y="10" width="10" height="8" rx="2" fill="#7C3AED"/>
    <rect x="12" y="12.5" width="4" height="3" rx="0.8" fill="#FDE68A"/>
  </svg>`,

  player: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="2.5" y="4" width="23" height="20" rx="4.5" fill="#532693"/>
    <path d="M6 9H22" stroke="#F6C620" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M11.5 11.5L19.5 15.8L11.5 20V11.5Z" fill="#F6C620"/>
  </svg>`,

  charts: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="3" y="4" width="22" height="20" rx="4" fill="#1E3A8A"/>
    <rect x="6.5" y="14" width="3.5" height="7" rx="1" fill="#38BDF8"/>
    <rect x="12.2" y="10" width="3.5" height="11" rx="1" fill="#FBBF24"/>
    <rect x="18" y="7.5" width="3.5" height="13.5" rx="1" fill="#34D399"/>
  </svg>`,

  help: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <circle cx="14" cy="14" r="10.5" fill="#0284C7"/>
    <path d="M11.2 11.2C11.2 9.5 12.4 8.5 14 8.5C15.7 8.5 16.9 9.5 16.9 11C16.9 12.5 15.7 13.2 14.5 13.9C14 14.2 14 14.7 14 15.5" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="14" cy="19.2" r="1.4" fill="#FFFFFF"/>
  </svg>`,

  projection: `<svg width="26" height="26" viewBox="0 0 28 28" fill="none">
    <rect x="3" y="6" width="15" height="13" rx="3" fill="#6366F1" fill-opacity="0.65"/>
    <rect x="10" y="9" width="15" height="13" rx="3" fill="#4F46E5" stroke="#FFFFFF" stroke-width="1.4"/>
    <path d="M14 15.5H21M18.5 13L21 15.5L18.5 18" stroke="#FDE68A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  file: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d="M4.5 2.5H12L15.5 6V17.5H4.5V2.5Z" fill="#E2E8F0" stroke="#64748B" stroke-width="1.2"/>
    <path d="M12 2.5V6H15.5" fill="#CBD5E1"/>
  </svg>`,

  folder: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d="M2 5C2 4.17 2.67 3.5 3.5 3.5H7.8L9.5 5.3H16.5C17.33 5.3 18 5.97 18 6.8V15C18 15.83 17.33 16.5 16.5 16.5H3.5C2.67 16.5 2 15.83 2 15V5Z" fill="#FBBF24"/>
  </svg>`,

  trash: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d="M4 5.5H16M7.5 3.5H12.5M6 5.5L6.7 16.5H13.3L14 5.5" stroke="#64748B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  bell: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path d="M10 3C7.2 3 5.5 5 5.5 7.8V11.8L4 14H16L14.5 11.8V7.8C14.5 5 12.8 3 10 3Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8.5 15.8C8.8 16.6 9.3 17 10 17C10.7 17 11.2 16.6 11.5 15.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`,

  widgetTray: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.8" fill="#6366F1"/>
    <rect x="11" y="2.5" width="6.5" height="6.5" rx="1.8" fill="#06B6D4"/>
    <rect x="2.5" y="11" width="6.5" height="6.5" rx="1.8" fill="#F59E0B"/>
    <rect x="11" y="11" width="6.5" height="6.5" rx="1.8" fill="#EC4899"/>
  </svg>`,
};

export function icon(name, size = null) {
  const raw = ICON_SVG[name] || ICON_SVG.file;
  if (!size) return raw;
  return raw.replace(/width="\d+"/, `width="${size}"`).replace(/height="\d+"/, `height="${size}"`);
}
