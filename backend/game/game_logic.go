package game

import "errors"

type GameState struct {
    Players []Player
    Turn    int
}

func (gs *GameState) ProcessTurn(playerID string, action string) error {
    player, err := gs.findPlayerByID(playerID)
    if err != nil {
        return err
    }

    if gs.Turn != player.Turn {
        return errors.New("it's not your turn")
    }

    // Implement action processing logic here
    // For example, moving a player or attacking

    gs.Turn = (gs.Turn + 1) % len(gs.Players) // Move to the next player's turn
    return nil
}

func (gs *GameState) findPlayerByID(playerID string) (*Player, error) {
    for _, player := range gs.Players {
        if player.ID == playerID {
            return &player, nil
        }
    }
    return nil, errors.New("player not found")
}