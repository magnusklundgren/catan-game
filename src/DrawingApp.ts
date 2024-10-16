export class DrawingApp {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private paint: boolean;

    private clickX: number[] = [];
    private clickY: number[] = [];
    private clickDrag: boolean[] = [];

    constructor(canvas : HTMLCanvasElement, ctx : CanvasRenderingContext2D) {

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

    private createUserEvents() {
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
    
    private redraw() {
        let clickX = this.clickX;
        let ctx = this.ctx;
        let clickDrag = this.clickDrag;
        let clickY = this.clickY;
        for (let i = 0; i < clickX.length; ++i) {
            ctx.beginPath();
            if (clickDrag[i] && i) {
                ctx.moveTo(clickX[i - 1], clickY[i - 1]);
            } else {
                ctx.moveTo(clickX[i] - 1, clickY[i]);
            }
    
            ctx.lineTo(clickX[i], clickY[i]);
            ctx.stroke();
        }
        ctx.closePath();
    }
    

    private addClick(x: number, y: number, dragging: boolean) {
        this.clickX.push(x);
        this.clickY.push(y);
        this.clickDrag.push(dragging);
    }
    
    private releaseEventHandler = () => {
        this.paint = false;
        this.redraw();
    }
    
    private cancelEventHandler = () => {
        this.paint = false;
    }
    
    private pressEventHandler = (e: MouseEvent | TouchEvent) => {
        let mouseX = (e as TouchEvent).changedTouches ?
                        (e as TouchEvent).changedTouches[0].pageX :
                        (e as MouseEvent).pageX;
        let mouseY = (e as TouchEvent).changedTouches ?
                        (e as TouchEvent).changedTouches[0].pageY :
                        (e as MouseEvent).pageY;
        mouseX -= this.canvas.offsetLeft;
        mouseY -= this.canvas.offsetTop;
    
        this.paint = true;
        this.addClick(mouseX, mouseY, false);
        this.redraw();
    }
    
    private dragEventHandler = (e: MouseEvent | TouchEvent) => {
        let mouseX = (e as TouchEvent).changedTouches ?
                        (e as TouchEvent).changedTouches[0].pageX :
                        (e as MouseEvent).pageX;
        let mouseY = (e as TouchEvent).changedTouches ?
                        (e as TouchEvent).changedTouches[0].pageY :
                        (e as MouseEvent).pageY;
        mouseX -= this.canvas.offsetLeft;
        mouseY -= this.canvas.offsetTop;
    
        if (this.paint) {
            this.addClick(mouseX, mouseY, true);
            this.redraw();
        }
    
        e.preventDefault();
    }
    
}