class Renderer {
    private canvas: HTMLCanvasElement;
    private context: CanvasRenderingContext2D;

    constructor(canvasId: string) {
        this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;
        this.context = this.canvas.getContext('2d')!;
    }

    renderGame(state: GameState): void {
        this.clearCanvas();
        this.drawPlayers(state.players);
        this.drawTurn(state.turn);
    }

    private clearCanvas(): void {
        this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    private drawPlayers(players: Player[]): void {
        players.forEach(player => {
            this.context.fillStyle = player.color; // Assuming Player has a color property
            this.context.fillRect(player.x, player.y, 50, 50); // Assuming Player has x and y properties
        });
    }

    private drawTurn(turn: number): void {
        this.context.fillStyle = 'black';
        this.context.font = '20px Arial';
        this.context.fillText(`Turn: ${turn}`, 10, 20);
    }
}