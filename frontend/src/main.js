"use strict";
// frontend/src/main.ts
Object.defineProperty(exports, "__esModule", { value: true });
var gameLoop_1 = require("./game/gameLoop");
var renderer_1 = require("./canvas/renderer");
var canvas = document.createElement('canvas');
var context = canvas.getContext('2d');
document.body.appendChild(canvas);
var gameState = {
    players: [],
    turn: 0
};
var renderer = new renderer_1.Renderer(context);
function initializeGame() {
    // Initialize game state and players here
    (0, gameLoop_1.startGameLoop)(gameState, renderer);
}
initializeGame();
