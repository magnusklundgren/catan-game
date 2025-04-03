// frontend/src/main.ts

import { startGameLoop } from './game/gameLoop';
import { Renderer } from './canvas/renderer';
import { GameState } from './game/state';

const canvas = document.createElement('canvas');
const context = canvas.getContext('2d');
document.body.appendChild(canvas);

const gameState: GameState = {
    players: [],
    turn: 0
};

const renderer = new Renderer(context);

function initializeGame() {
    // Initialize game state and players here
    startGameLoop(gameState, renderer);
}

initializeGame();