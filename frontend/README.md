# Frontend README

# Turn-Based Strategy Game - Frontend

This is the frontend part of the Turn-Based Strategy Game project. The frontend is built using TypeScript and utilizes the HTML canvas for rendering graphical elements. Below are the details on how to set up and run the frontend.

## Project Structure

- `src/`: Contains the source code for the frontend.
  - `index.html`: The main HTML file that sets up the canvas and includes the compiled JavaScript.
  - `main.ts`: The entry point for the TypeScript application.
  - `canvas/renderer.ts`: Contains the Renderer class for drawing the game state on the canvas.
  - `game/`: Contains game logic files.
    - `gameLoop.ts`: Manages the game loop.
    - `player.ts`: Defines the Player class.
    - `state.ts`: Defines the GameState interface.
  - `utils/helpers.ts`: Contains utility functions for the game.

## Getting Started

1. **Clone the repository:**
   ```
   git clone <repository-url>
   cd turn-based-strategy-game/frontend
   ```

2. **Install dependencies:**
   ```
   npm install
   ```

3. **Build the project:**
   ```
   npm run build
   ```

4. **Open `index.html` in a web browser to play the game.**

## Development

During development, you can run the following command to watch for changes and automatically rebuild the project:
```
npm run watch
```

## Contributing

Feel free to contribute to the project by submitting issues or pull requests. 

## License

This project is licensed under the MIT License.