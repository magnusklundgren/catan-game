import { DrawingApp } from "./DrawingApp.js"

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

new DrawingApp(canvas, ctx);
console.log('hello, world!');