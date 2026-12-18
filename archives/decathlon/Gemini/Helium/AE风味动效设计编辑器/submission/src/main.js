import { EditorApp } from './ui/app.js';
import { installVideoExportBridge } from './ui/exportBridge.js';

// Register bundled offline font CSS names for Canvas2D fallback preview
const style = document.createElement('style');
style.textContent = `
@font-face {
  font-family: 'NotoSerifSCBlack';
  src: url('./vendor/fonts/noto-serif-sc-black.ttf') format('truetype');
  font-weight: 900;
}
@font-face {
  font-family: 'NotoSansSCBold';
  src: url('./vendor/fonts/noto-sans-sc-bold.ttf') format('truetype');
  font-weight: 700;
}
`;
document.head.appendChild(style);

const app = new EditorApp();
installVideoExportBridge(app);

// Helpful diagnostic handle for verification/inspection
window.__yaoframe = app;
