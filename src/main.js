import './ui/styles.css';
import { GameEngine } from './engine/runner.js';
import { AudioController } from './engine/audio.js';
import { GameUI } from './ui/ui.js';
import { NODE_MAP } from './story/index.js';

const audio = new AudioController();
const engine = new GameEngine({ audio });
const rootEl = document.getElementById('app');
const ui = new GameUI(rootEl, engine);

const params = new URLSearchParams(window.location.search);
const previewNode = params.get('node');
if (previewNode && NODE_MAP[previewNode]) {
  ui.enterGame();
  engine.goToNode(previewNode);
}
const previewModal = params.get('modal');
if (previewModal && ['status', 'save', 'log', 'settings'].includes(previewModal)) {
  ui.activeModal = previewModal;
  ui.renderModalOnly();
}
