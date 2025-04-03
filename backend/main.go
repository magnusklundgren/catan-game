package main

import (
    "net/http"
    "log"
)

func main() {
    http.HandleFunc("/api/game", gameHandler)
    http.HandleFunc("/api/player", playerHandler)

    log.Println("Starting server on :8080")
    err := http.ListenAndServe(":8080", nil)
    if err != nil {
        log.Fatal(err)
    }
}

func gameHandler(w http.ResponseWriter, r *http.Request) {
    // Handle game state requests
}

func playerHandler(w http.ResponseWriter, r *http.Request) {
    // Handle player actions
}