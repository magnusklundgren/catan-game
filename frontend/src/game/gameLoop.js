"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startGameLoop = startGameLoop;
function startGameLoop() {
    var lastTime = 0;
    function update(deltaTime) {
        // Update game state logic here
    }
    function render() {
        // Render the game state here
    }
    function gameLoop(timestamp) {
        var deltaTime = timestamp - lastTime;
        lastTime = timestamp;
        update(deltaTime);
        render();
        requestAnimationFrame(gameLoop);
    }
    requestAnimationFrame(gameLoop);
}
