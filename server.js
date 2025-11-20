const express = require('express');
const app = express();
const http = require('http');
const server = http.createServer(app);
const { Server } = require("socket.io");
const io = new Server(server);
const path = require('path');

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

function generateRoomCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let result = '';
    for (let i = 0; i < 4; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    socket.on('createRoom', () => {
        const roomCode = generateRoomCode();
        rooms[roomCode] = {
            hostId: socket.id,
            players: [{ id: socket.id, color: 'blue', role: 'Gamadorn' }], // Host is always Blue/Gamadorn
            gameState: null,
            started: false
        };
        socket.join(roomCode);
        socket.emit('roomCreated', { roomCode, playerId: socket.id, role: 'host' });
        io.to(roomCode).emit('playerListUpdate', rooms[roomCode].players);
        console.log(`Room created: ${roomCode} by ${socket.id}`);
    });

    socket.on('joinRoom', (roomCode) => {
        roomCode = roomCode.toUpperCase();
        const room = rooms[roomCode];
        if (room) {
            if (room.players.length >= 4) {
                socket.emit('error', 'Room is full');
                return;
            }
            if (room.started) {
                socket.emit('error', 'Game already started');
                return;
            }

            const colors = ['blue', 'red', 'green', 'yellow'];
            const roles = ['Gamadorn', 'Meatball Mario', 'Luigi\'s Cousin', 'Yellow Guy'];
            const playerIndex = room.players.length;
            
            const newPlayer = { 
                id: socket.id, 
                color: colors[playerIndex], 
                role: roles[playerIndex] 
            };
            
            room.players.push(newPlayer);
            socket.join(roomCode);
            
            socket.emit('roomJoined', { roomCode, playerId: socket.id, role: 'client', playerIndex });
            io.to(roomCode).emit('playerListUpdate', room.players);
            console.log(`User ${socket.id} joined room ${roomCode}`);
        } else {
            socket.emit('error', 'Room not found');
        }
    });

    socket.on('startGame', (roomCode) => {
        const room = rooms[roomCode];
        if (room && room.hostId === socket.id) {
            room.started = true;
            io.to(roomCode).emit('gameStarted');
        }
    });

    // Client sends input, Server relays to Host (if sender is not host)
    // Actually, simpler: Send input to room. Host listens, ignores own echo or handles it.
    // Better: Send input specifically to Host.
    socket.on('playerInput', ({ roomCode, input }) => {
        const room = rooms[roomCode];
        if (room) {
            // Check for special host events
            if (input.type === 'hostLevelUp') {
                io.to(roomCode).emit('levelUp', { options: input.options });
                // Also broadcast the paused state via gameStateUpdate if needed, 
                // but Client.js handles it via normal gameState emission.
            } else if (input.type === 'selectUpgrade') {
                // Forward selection to Host
                io.to(room.hostId).emit('remoteSelectUpgrade', { playerId: socket.id, upgradeId: input.upgradeId });
            } else {
                // Standard Input
                io.to(room.hostId).emit('remotePlayerInput', { playerId: socket.id, input });
            }
        }
    });

    // Host sends game state, Server broadcasts to room
    socket.on('gameState', ({ roomCode, state }) => {
        socket.to(roomCode).emit('gameStateUpdate', state);
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        // Handle cleanup - if host leaves, close room? or migrate host?
        // For MVP, just delete room or remove player.
        for (const code in rooms) {
            const room = rooms[code];
            const index = room.players.findIndex(p => p.id === socket.id);
            if (index !== -1) {
                room.players.splice(index, 1);
                io.to(code).emit('playerListUpdate', room.players);
                
                if (room.players.length === 0) {
                    delete rooms[code];
                } else if (room.hostId === socket.id) {
                    // Host left, end game or migrate
                    io.to(code).emit('error', 'Host disconnected. Game over.');
                    delete rooms[code]; 
                }
                break;
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

