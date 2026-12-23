/**
 * main.js — entry point. Boots the Game inside #game-root.
 * All UI text/DOM comes from src/ui/UI.js + src/strings.js.
 */
import './style.css';
import { Game } from './game/Game.js';
import { STRINGS } from './strings.js';

const root = document.getElementById('game-root');
const uiRoot = document.getElementById('ui-root');
document.title = STRINGS.title;

if (!root || !uiRoot) {
  throw new Error('Missing #game-root / #ui-root in index.html');
}

const game = new Game(root, uiRoot);

// Handy for tinkering in the browser console: game.startGame(1), etc.
window.__tukTuk = game;
