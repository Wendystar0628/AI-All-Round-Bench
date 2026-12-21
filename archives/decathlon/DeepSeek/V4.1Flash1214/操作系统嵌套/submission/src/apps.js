import { FilesApp } from './apps-files.js';
import { SheetApp } from './apps-sheet.js';
import { WidgetsApp } from './apps-widgets.js';
import { EditorApp } from './apps-editor.js';
import { BrowserApp } from './apps-browser.js';
import { TasksApp } from './apps-tasks.js';
import { SettingsApp } from './apps-settings.js';
import { ManualApp } from './apps-manual.js';
import { PlayerApp } from './apps-player.js';
import { ChartApp } from './apps-charts.js';
import { ProjectionApp } from './apps-projection.js';

export function createAppView(os, win, wv, container) {
  switch (win.appId) {
    case 'files': return new FilesApp(os, win, wv, container);
    case 'spreadsheet': return new SheetApp(os, win, wv, container);
    case 'widgets': return new WidgetsApp(os, win, wv, container);
    case 'editor': return new EditorApp(os, win, wv, container);
    case 'browser': return new BrowserApp(os, win, wv, container);
    case 'tasks': return new TasksApp(os, win, wv, container);
    case 'settings': return new SettingsApp(os, win, wv, container);
    case 'manual': return new ManualApp(os, win, wv, container);
    case 'player': return new PlayerApp(os, win, wv, container);
    case 'charts': return new ChartApp(os, win, wv, container);
    case 'projection': return new ProjectionApp(os, win, wv, container);
    default: throw new Error('未知应用：' + win.appId);
  }
}
