export function startGameLoop(): void {
    let lastTime: number = 0;

    function update(deltaTime: number): void {
        // Update game state logic here
    }

    function render(): void {
        // Render the game state here
    }

    function gameLoop(timestamp: number): void {
        const deltaTime = timestamp - lastTime;
        lastTime = timestamp;

        update(deltaTime);
        render();

        requestAnimationFrame(gameLoop);
    }

    requestAnimationFrame(gameLoop);
}