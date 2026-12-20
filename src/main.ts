import './style.css';
import { APP_TITLE } from './shell.ts';
import { mountApp } from './ui/app.ts';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root element');
}
document.title = APP_TITLE;
mountApp(root);
