var Renderer = /** @class */ (function () {
    function Renderer(canvasId) {
        this.canvas = document.getElementById(canvasId);
        this.context = this.canvas.getContext('2d');
    }
    Renderer.prototype.renderGame = function (state) {
        this.clearCanvas();
        this.drawPlayers(state.players);
        this.drawTurn(state.turn);
    };
    Renderer.prototype.clearCanvas = function () {
        this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    };
    Renderer.prototype.drawPlayers = function (players) {
        var _this = this;
        players.forEach(function (player) {
            _this.context.fillStyle = player.color; // Assuming Player has a color property
            _this.context.fillRect(player.x, player.y, 50, 50); // Assuming Player has x and y properties
        });
    };
    Renderer.prototype.drawTurn = function (turn) {
        this.context.fillStyle = 'black';
        this.context.font = '20px Arial';
        this.context.fillText("Turn: ".concat(turn), 10, 20);
    };
    return Renderer;
}());
