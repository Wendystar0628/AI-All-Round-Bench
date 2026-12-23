// 根系统应用登记
import files from './files.js';
import spreadsheet from './spreadsheet.js';
import widgets from './widgets.js';
import editor from './editor.js';
import browser from './browser.js';
import tasks from './tasks.js';
import settings from './settings.js';
import help from './help.js';

export const APPS = { files, spreadsheet, widgets, editor, browser, tasks, settings, help };
export const APP_ORDER = ['files', 'spreadsheet', 'browser', 'editor', 'widgets', 'tasks', 'settings', 'help'];
