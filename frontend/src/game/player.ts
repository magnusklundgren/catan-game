class Player {
    name: string;

    constructor(name: string) {
        this.name = name;
    }

    move(direction: string): void {
        console.log(`${this.name} moves ${direction}`);
        // Implement movement logic here
    }
}

export default Player;