import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

const PORT = process.env.PORT || 3000;

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
    },
  });

  // Game State
  const GAME_DURATION = 5 * 60 * 1000; // 5 minutes
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 10;
  const COIN_SPAWN_INTERVAL = 3000;
  const MAX_COINS = 50;

  let gameState = 'WAITING'; // WAITING, PLAYING, ENDED
  let gameStartTime = 0;
  let gameEndTime = 0;
  let players: Record<string, any> = {};
  let coins: Record<string, any> = {};
  let coinSpawnTimer: NodeJS.Timeout | null = null;
  let gameLoopTimer: NodeJS.Timeout | null = null;

  function resetGame() {
    gameState = 'WAITING';
    gameStartTime = 0;
    gameEndTime = 0;
    coins = {};
    if (coinSpawnTimer) clearInterval(coinSpawnTimer);
    if (gameLoopTimer) clearInterval(gameLoopTimer);
    
    // Reset players
    Object.values(players).forEach(p => {
      p.role = 'SURVIVOR';
      p.state = 'ALIVE';
      p.coins = 0;
      p.speedLevel = 0;
      p.staminaLevel = 0;
      p.reviveLevel = 0;
      p.x = (Math.random() - 0.5) * 20;
      p.y = 1;
      p.z = (Math.random() - 0.5) * 20;
    });
    
    io.emit('gameStateUpdate', getGameStatePayload());
  }

  function startGame() {
    const playerIds = Object.keys(players);
    if (playerIds.length < MIN_PLAYERS) return;

    gameState = 'PLAYING';
    gameStartTime = Date.now();
    gameEndTime = gameStartTime + GAME_DURATION;

    // Assign Monster
    const monsterId = playerIds[Math.floor(Math.random() * playerIds.length)];
    
    Object.values(players).forEach(p => {
      p.role = p.id === monsterId ? 'MONSTER' : 'SURVIVOR';
      p.state = 'ALIVE';
      p.coins = 0;
      p.x = (Math.random() - 0.5) * 20;
      p.y = 1;
      p.z = (Math.random() - 0.5) * 20;
    });

    coins = {};
    
    io.emit('gameStarted', getGameStatePayload());

    coinSpawnTimer = setInterval(spawnCoin, COIN_SPAWN_INTERVAL);
    gameLoopTimer = setInterval(gameLoop, 1000 / 20); // 20 ticks per second
  }

  function spawnCoin() {
    if (Object.keys(coins).length >= MAX_COINS) return;
    const id = uuidv4();
    coins[id] = {
      id,
      x: (Math.random() - 0.5) * 40,
      y: 1,
      z: (Math.random() - 0.5) * 40,
    };
    io.emit('coinSpawned', coins[id]);
  }

  function gameLoop() {
    if (gameState !== 'PLAYING') return;

    const now = Date.now();
    if (now >= gameEndTime) {
      endGame('SURVIVORS_WIN');
      return;
    }

    // Check win condition (all survivors dead)
    const survivors = Object.values(players).filter(p => p.role === 'SURVIVOR');
    const aliveSurvivors = survivors.filter(p => p.state === 'ALIVE');
    
    if (survivors.length > 0 && aliveSurvivors.length === 0) {
      endGame('MONSTER_WINS');
      return;
    }

    io.emit('tick', {
      timeRemaining: Math.max(0, gameEndTime - now),
      players: players
    });
  }

  function endGame(reason: string) {
    gameState = 'ENDED';
    if (coinSpawnTimer) clearInterval(coinSpawnTimer);
    if (gameLoopTimer) clearInterval(gameLoopTimer);
    
    io.emit('gameEnded', {
      reason,
      players: Object.values(players).map(p => ({
        id: p.id,
        name: p.name,
        role: p.role,
        coins: p.coins,
        survived: p.role === 'SURVIVOR' && p.state === 'ALIVE'
      }))
    });
  }

  function getGameStatePayload() {
    return {
      gameState,
      timeRemaining: Math.max(0, gameEndTime - Date.now()),
      players,
      coins
    };
  }

  io.on('connection', (socket) => {
    console.log('Player connected:', socket.id);

    socket.on('joinGame', (name: string) => {
      if (Object.keys(players).length >= MAX_PLAYERS) {
        socket.emit('error', 'Game is full');
        return;
      }

      const isMidGame = gameState !== 'WAITING';
      
      players[socket.id] = {
        id: socket.id,
        name: name.substring(0, 15) || 'Player',
        x: (Math.random() - 0.5) * 20,
        y: 1,
        z: (Math.random() - 0.5) * 20,
        rotation: 0,
        role: 'SURVIVOR',
        state: isMidGame ? 'DEAD' : 'ALIVE', // Join as dead if game in progress
        coins: 0,
        speedLevel: 0,
        staminaLevel: 0,
        reviveLevel: 0
      };

      socket.emit('joined', getGameStatePayload());
      io.emit('playerJoined', players[socket.id]);
    });

    socket.on('startGame', () => {
      if (gameState === 'WAITING' && Object.keys(players).length >= MIN_PLAYERS) {
        startGame();
      }
    });

    socket.on('updatePosition', (data: { x: number, y: number, z: number, rotation: number, state?: string }) => {
      const player = players[socket.id];
      if (!player) return;
      
      // Basic validation
      player.x = data.x;
      player.y = data.y;
      player.z = data.z;
      player.rotation = data.rotation;
      if (data.state && player.state === 'ALIVE') {
          // Allow client to update animation state
          player.animState = data.state;
      }
    });

    socket.on('collectCoin', (coinId: string) => {
      if (gameState !== 'PLAYING') return;
      const player = players[socket.id];
      if (!player || player.state !== 'ALIVE') return;

      if (coins[coinId]) {
        // Distance check
        const dx = player.x - coins[coinId].x;
        const dz = player.z - coins[coinId].z;
        const dist = Math.sqrt(dx*dx + dz*dz);
        
        if (dist < 5) { // Collection radius
          delete coins[coinId];
          player.coins += 1;
          io.emit('coinCollected', { coinId, playerId: socket.id, coins: player.coins });
        }
      }
    });

    socket.on('catchPlayer', (targetId: string) => {
      if (gameState !== 'PLAYING') return;
      const monster = players[socket.id];
      const target = players[targetId];

      if (!monster || monster.role !== 'MONSTER' || monster.state !== 'ALIVE') return;
      if (!target || target.role !== 'SURVIVOR' || target.state !== 'ALIVE') return;

      // Distance check
      const dx = monster.x - target.x;
      const dz = monster.z - target.z;
      const dist = Math.sqrt(dx*dx + dz*dz);

      if (dist < 8) { // Catch radius (generous for latency)
        target.state = 'DEAD';
        io.emit('playerCaught', { monsterId: socket.id, targetId });
      }
    });

    socket.on('revivePlayer', (targetId: string) => {
      if (gameState !== 'PLAYING') return;
      const reviver = players[socket.id];
      const target = players[targetId];

      if (!reviver || reviver.role !== 'SURVIVOR' || reviver.state !== 'ALIVE') return;
      if (!target || target.role !== 'SURVIVOR' || target.state !== 'DEAD') return;

      // Distance check
      const dx = reviver.x - target.x;
      const dz = reviver.z - target.z;
      const dist = Math.sqrt(dx*dx + dz*dz);

      if (dist < 8) { // Revive radius (generous for latency)
        target.state = 'ALIVE';
        io.emit('playerRevived', { reviverId: socket.id, targetId });
      }
    });

    socket.on('buyUpgrade', (upgradeType: string) => {
      const player = players[socket.id];
      if (!player) return;

      if (upgradeType === 'INSTANT_REVIVE') {
        if (player.state === 'DEAD' && player.coins >= 5) {
          player.coins -= 5;
          player.state = 'ALIVE';
          io.emit('playerRevived', { reviverId: socket.id, targetId: socket.id });
          socket.emit('upgradeBought', { type: upgradeType, coins: player.coins });
        }
      } else if (upgradeType === 'SPEED') {
        if (player.coins >= 3 && player.speedLevel < 3) {
          player.coins -= 3;
          player.speedLevel += 1;
          socket.emit('upgradeBought', { type: upgradeType, level: player.speedLevel, coins: player.coins });
        }
      } else if (upgradeType === 'STAMINA') {
        if (player.coins >= 3 && player.staminaLevel < 3) {
          player.coins -= 3;
          player.staminaLevel += 1;
          socket.emit('upgradeBought', { type: upgradeType, level: player.staminaLevel, coins: player.coins });
        }
      }
    });

    socket.on('playAgain', () => {
      if (gameState === 'ENDED') {
        resetGame();
      }
    });

    socket.on('disconnect', () => {
      console.log('Player disconnected:', socket.id);
      delete players[socket.id];
      io.emit('playerLeft', socket.id);

      if (Object.keys(players).length < MIN_PLAYERS && gameState === 'PLAYING') {
        endGame('NOT_ENOUGH_PLAYERS');
      } else if (gameState === 'PLAYING') {
         // Check if monster left
         const hasMonster = Object.values(players).some(p => p.role === 'MONSTER');
         if (!hasMonster) {
             endGame('SURVIVORS_WIN');
         }
      }
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
