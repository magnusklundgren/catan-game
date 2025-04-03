# catan-game

### TODO:

**Backend**

- Implement FRP library in Haskell for use in the project (maybe, TBD if worth to use FRP for turn based game)
- Game Logic
- Multiplayer - Lobbies
- States

**Frontend**
- Canvas with game
- Sprites for game
- Placement animations
- Score
- UI for cards/actions


# 
# Turn-Based Strategy Game

This project is a turn-based strategy game developed using TypeScript for the frontend and Go for the backend. The game is designed to run in the browser, utilizing the HTML canvas for rendering graphical elements. 

## Project Structure

```
turn-based-strategy-game
├── frontend
│   ├── src
│   │   ├── index.html          # Main HTML file for the game
│   │   ├── main.ts             # Entry point for the TypeScript frontend
│   │   ├── canvas
│   │   │   └── renderer.ts     # Handles rendering of the game on the canvas
│   │   ├── game
│   │   │   ├── gameLoop.ts     # Manages the game loop
│   │   │   ├── player.ts       # Player class and actions
│   │   │   └── state.ts        # Defines the game state structure
│   │   └── utils
│   │       └── helpers.ts      # Utility functions for the game
│   ├── package.json             # NPM configuration for frontend
│   ├── tsconfig.json            # TypeScript configuration
│   └── README.md                # Frontend documentation
├── backend
│   ├── main.go                  # Entry point for the Go backend
│   ├── game
│   │   ├── game_logic.go        # Core game logic implementation
│   │   └── player.go            # Player struct and actions
│   └── README.md                # Backend documentation
└── README.md                    # Overall project documentation
```

## Getting Started

### Prerequisites

- Node.js and npm installed for the frontend
- Go installed for the backend

### Frontend Setup

1. Navigate to the `frontend` directory.
2. Install dependencies:
   ```
   npm install
   ```
3. Build and run the frontend:
   ```
   npm start
   ```

### Backend Setup

1. Navigate to the `backend` directory.
2. Run the Go server:
   ```
   go run main.go
   ```

## Game Rules

- Players take turns to perform actions.
- The game state is managed on the server, and players interact with it through the frontend.
- The objective is to outmaneuver opponents and achieve victory through strategic decisions.

## Contributing

Feel free to fork the repository and submit pull requests for any improvements or features you would like to add. 

## License

This project is open-source and available under the MIT License.