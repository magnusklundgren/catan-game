# Backend Documentation for Turn-Based Strategy Game

This README file provides an overview of the backend implementation for the Turn-Based Strategy Game. The backend is built using Go and is responsible for managing game state, player actions, and serving requests from the frontend.

## Project Structure

The backend consists of the following files:

- `main.go`: The entry point for the backend server. It sets up the HTTP server and routes for handling game-related requests.
- `game/`: This directory contains the core game logic and player management.
  - `game_logic.go`: Implements the main game logic, including turn processing and game state management.
  - `player.go`: Defines the Player struct and methods for managing player actions and state.

## Getting Started

To run the backend server, follow these steps:

1. Ensure you have Go installed on your machine. You can download it from [golang.org](https://golang.org/dl/).
2. Navigate to the `backend` directory in your terminal.
3. Run the server using the command:
   ```
   go run main.go
   ```
4. The server will start and listen for incoming requests.

## API Endpoints

The backend exposes several API endpoints to interact with the game:

- `POST /api/game/move`: Processes a player's move.
- `GET /api/game/state`: Retrieves the current game state.

## Game Logic

The core game logic is implemented in `game_logic.go`, where the rules for processing turns and managing game state are defined. The `player.go` file contains the Player struct, which holds player-specific information and methods for actions.

## Contributing

If you would like to contribute to the backend, please fork the repository and submit a pull request with your changes. Make sure to follow the coding standards and include tests for any new features.

## License

This project is licensed under the MIT License. See the LICENSE file for more details.