import './style.css';
import { APP_TITLE, mountAppShell } from './shell.ts';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root element');
}
document.title = APP_TITLE;
mountAppShell(root);
