"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const DrawingApp_js_1 = require("./DrawingApp.js");
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext("2d");
new DrawingApp_js_1.DrawingApp(canvas, ctx);
console.log('hello, world!');
