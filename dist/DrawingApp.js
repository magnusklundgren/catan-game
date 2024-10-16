"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DrawingApp = void 0;
class DrawingApp {
    constructor(canvas, ctx) {
        this.clickX = [];
        this.clickY = [];
        this.clickDrag = [];
        this.releaseEventHandler = () => {
            this.paint = false;
            this.redraw();
        };
        this.cancelEventHandler = () => {
            this.paint = false;
        };
        this.pressEventHandler = (e) => {
            let mouseX = e.changedTouches ?
                e.changedTouches[0].pageX :
                e.pageX;
            let mouseY = e.changedTouches ?
                e.changedTouches[0].pageY :
                e.pageY;
            mouseX -= this.canvas.offsetLeft;
            mouseY -= this.canvas.offsetTop;
            this.paint = true;
            this.addClick(mouseX, mouseY, false);
            this.redraw();
        };
        this.dragEventHandler = (e) => {
            let mouseX = e.changedTouches ?
                e.changedTouches[0].pageX :
                e.pageX;
            let mouseY = e.changedTouches ?
                e.changedTouches[0].pageY :
                e.pageY;
            mouseX -= this.canvas.offsetLeft;
            mouseY -= this.canvas.offsetTop;
            if (this.paint) {
                this.addClick(mouseX, mouseY, true);
                this.redraw();
            }
            e.preventDefault();
        };
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'black';
        ctx.lineWidth = 1;
        this.canvas = canvas;
        this.ctx = ctx;
        this.redraw();
        this.createUserEvents();
        this.paint = false;
    }
    createUserEvents() {
        let canvas = this.canvas;
        canvas.addEventListener("mousedown", this.pressEventHandler);
        canvas.addEventListener("mousemove", this.dragEventHandler);
        canvas.addEventListener("mouseup", this.releaseEventHandler);
        canvas.addEventListener("mouseout", this.cancelEventHandler);
        canvas.addEventListener("touchstart", this.pressEventHandler);
        canvas.addEventListener("touchmove", this.dragEventHandler);
        canvas.addEventListener("touchend", this.releaseEventHandler);
        canvas.addEventListener("touchcancel", this.cancelEventHandler);
    }
    redraw() {
        let clickX = this.clickX;
        let ctx = this.ctx;
        let clickDrag = this.clickDrag;
        let clickY = this.clickY;
        for (let i = 0; i < clickX.length; ++i) {
            ctx.beginPath();
            if (clickDrag[i] && i) {
                ctx.moveTo(clickX[i - 1], clickY[i - 1]);
            }
            else {
                ctx.moveTo(clickX[i] - 1, clickY[i]);
            }
            ctx.lineTo(clickX[i], clickY[i]);
            ctx.stroke();
        }
        ctx.closePath();
    }
    addClick(x, y, dragging) {
        this.clickX.push(x);
        this.clickY.push(y);
        this.clickDrag.push(dragging);
    }
}
exports.DrawingApp = DrawingApp;
