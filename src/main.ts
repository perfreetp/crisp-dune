// 入口：注册全部 Web Components
import { GLOBAL_CSS } from './ui/styles';
import { registerComponents } from './ui/app-shell';

const style = document.createElement('style');
style.textContent = GLOBAL_CSS;
document.head.appendChild(style);

registerComponents();
