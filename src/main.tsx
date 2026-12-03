import { render } from 'solid-js/web';
import App from './ui/App';
import './ui/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 挂载节点');

render(() => <App />, root);
