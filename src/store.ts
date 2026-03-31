import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { FirebaseUser, db, doc, updateDoc, increment, handleFirestoreError, OperationType } from './firebase';

interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  coins: number;
  highScore: number;
  speedLevel: number;
  createdAt: any;
  lastSeen: any;
}

interface Player {
  id: string;
  name: string;
  role: 'MONSTER' | 'SURVIVOR';
  state: 'ALIVE' | 'DEAD';
  x: number;
  y: number;
  z: number;
  rotation: number;
  coins: number;
  speedLevel: number;
  staminaLevel: number;
  reviveLevel: number;
  animState?: string;
}

interface Coin {
  id: string;
  x: number;
  y: number;
  z: number;
}

interface GameState {
  socket: Socket | null;
  gameState: 'MENU' | 'WAITING' | 'PLAYING' | 'ENDED';
  timeRemaining: number;
  players: Record<string, Player>;
  coins: Record<string, Coin>;
  myId: string | null;
  isBotMode: boolean;
  botSettings: { count: number; role: 'MONSTER' | 'SURVIVOR' };
  endReason: string | null;
  endPlayers: any[];
  isLocked: boolean;
  user: FirebaseUser | null;
  profile: UserProfile | null;
  isAuthReady: boolean;
  botInterval: NodeJS.Timeout | null;
  
  setUser: (user: FirebaseUser | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setAuthReady: (ready: boolean) => void;
  buyPersistentUpgrade: (type: 'SPEED') => Promise<void>;
  connect: (name: string) => void;
  startBotGame: (settings: { count: number; role: 'MONSTER' | 'SURVIVOR' }, name: string) => void;
  startGame: () => void;
  setLocked: (locked: boolean) => void;
  updatePosition: (x: number, y: number, z: number, rotation: number, state?: string) => void;
  collectCoin: (id: string) => void;
  catchPlayer: (id: string) => void;
  revivePlayer: (id: string) => void;
  buyUpgrade: (type: string) => void;
  leaveGame: () => void;
  playAgain: () => void;
  setLocalState: (update: Partial<GameState>) => void;
}

export const useGameStore = create<GameState>((set, get) => ({
  socket: null,
  gameState: 'MENU',
  timeRemaining: 0,
  players: {},
  coins: {},
  myId: null,
  isBotMode: false,
  botSettings: { count: 5, role: 'SURVIVOR' },
  endReason: null,
  endPlayers: [],
  isLocked: false,
  user: null,
  profile: null,
  isAuthReady: false,
  botInterval: null as any,

  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setAuthReady: (ready) => set({ isAuthReady: ready }),

  buyPersistentUpgrade: async (type) => {
    const { profile, user } = get();
    if (!profile || !user) return;

    const cost = (profile.speedLevel + 1) * 10;
    if (profile.coins >= cost && profile.speedLevel < 10) {
      const userRef = doc(db, 'users', user.uid);
      try {
        await updateDoc(userRef, {
          coins: increment(-cost),
          speedLevel: increment(1)
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  },

  setLocalState: (update) => set((state) => ({ ...state, ...update })),

  setLocked: (locked: boolean) => set({ isLocked: locked }),

  connect: (name: string) => {
    const socketUrl = import.meta.env.VITE_APP_URL || window.location.origin;
    const socket = io(socketUrl);
    set({ isBotMode: false });

    socket.on('connect', () => {
      set({ socket, myId: socket.id });
      socket.emit('joinGame', name);
    });

    socket.on('joined', (data: any) => {
      set({
        gameState: data.gameState,
        timeRemaining: data.timeRemaining,
        players: data.players,
        coins: data.coins
      });
    });

    socket.on('playerJoined', (player: Player) => {
      set((state) => ({
        players: { ...state.players, [player.id]: player }
      }));
    });

    socket.on('playerLeft', (id: string) => {
      set((state) => {
        const newPlayers = { ...state.players };
        delete newPlayers[id];
        return { players: newPlayers };
      });
    });

    socket.on('gameStarted', (data: any) => {
      set({
        gameState: 'PLAYING',
        timeRemaining: data.timeRemaining,
        players: data.players,
        coins: data.coins
      });
    });

    socket.on('tick', (data: any) => {
      set((state) => {
        // Only update other players' positions to avoid jitter for local player
        const newPlayers = { ...state.players };
        for (const id in data.players) {
          if (id !== state.myId) {
            newPlayers[id] = data.players[id];
          } else {
            // Update local player's non-positional state
            newPlayers[id].state = data.players[id].state;
            newPlayers[id].coins = data.players[id].coins;
            newPlayers[id].role = data.players[id].role;
          }
        }
        return {
          timeRemaining: data.timeRemaining,
          players: newPlayers
        };
      });
    });

    socket.on('coinSpawned', (coin: Coin) => {
      set((state) => ({
        coins: { ...state.coins, [coin.id]: coin }
      }));
    });

    socket.on('coinCollected', (data: { coinId: string, playerId: string, coins: number }) => {
      set((state) => {
        const newCoins = { ...state.coins };
        delete newCoins[data.coinId];
        
        const newPlayers = { ...state.players };
        if (newPlayers[data.playerId]) {
          newPlayers[data.playerId].coins = data.coins;
        }
        
        return { coins: newCoins, players: newPlayers };
      });
    });

    socket.on('playerCaught', (data: { monsterId: string, targetId: string }) => {
      set((state) => {
        const newPlayers = { ...state.players };
        if (newPlayers[data.targetId]) {
          newPlayers[data.targetId].state = 'DEAD';
        }
        return { players: newPlayers };
      });
    });

    socket.on('playerRevived', (data: { reviverId: string, targetId: string }) => {
      set((state) => {
        const newPlayers = { ...state.players };
        if (newPlayers[data.targetId]) {
          newPlayers[data.targetId].state = 'ALIVE';
        }
        return { players: newPlayers };
      });
    });

    socket.on('upgradeBought', (data: { type: string, level?: number, coins: number }) => {
      set((state) => {
        if (!state.myId) return state;
        const newPlayers = { ...state.players };
        const me = newPlayers[state.myId];
        if (me) {
          me.coins = data.coins;
          if (data.type === 'SPEED' && data.level) me.speedLevel = data.level;
          if (data.type === 'STAMINA' && data.level) me.staminaLevel = data.level;
          if (data.type === 'INSTANT_REVIVE') me.state = 'ALIVE';
        }
        return { players: newPlayers };
      });
    });

    socket.on('gameEnded', (data: { reason: string, players: any[] }) => {
      set({
        gameState: 'ENDED',
        endReason: data.reason,
        endPlayers: data.players
      });
    });

    socket.on('gameStateUpdate', (data: any) => {
      set({
        gameState: data.gameState,
        timeRemaining: data.timeRemaining,
        players: data.players,
        coins: data.coins
      });
    });
  },

  startBotGame: (settings, name) => {
    const { profile, botInterval: existingInterval } = get();
    if (existingInterval) clearInterval(existingInterval);

    const myId = 'local-player';
    const players: Record<string, Player> = {
      [myId]: {
        id: myId,
        name: name || 'Player',
        role: settings.role,
        state: 'ALIVE',
        x: 0, y: 0, z: 0,
        rotation: 0,
        coins: 0,
        speedLevel: profile?.speedLevel || 0,
        staminaLevel: 1,
        reviveLevel: 1
      }
    };

    // Spawn bots
    for (let i = 0; i < settings.count; i++) {
      const botId = `bot-${i}`;
      const role = (settings.role === 'SURVIVOR' && i === 0) ? 'MONSTER' : 'SURVIVOR';
      players[botId] = {
        id: botId,
        name: `Bot ${i + 1}`,
        role: role,
        state: 'ALIVE',
        x: (Math.random() - 0.5) * 40,
        y: 0,
        z: (Math.random() - 0.5) * 40,
        rotation: Math.random() * Math.PI * 2,
        coins: 0,
        speedLevel: 1,
        staminaLevel: 1,
        reviveLevel: 1
      };
    }

    // Spawn coins
    const coins: Record<string, Coin> = {};
    for (let i = 0; i < 20; i++) {
      const id = `coin-${i}`;
      coins[id] = {
        id,
        x: (Math.random() - 0.5) * 45,
        y: 0.5,
        z: (Math.random() - 0.5) * 45
      };
    }

    set({
      isBotMode: true,
      botSettings: settings,
      gameState: 'PLAYING',
      myId,
      players,
      coins,
      timeRemaining: 180 * 1000
    });

    // Start bot game loop
    const interval = setInterval(() => {
      const state = get();
      if (!state.isBotMode || state.gameState !== 'PLAYING') {
        clearInterval(interval);
        return;
      }

      const players = { ...state.players };
      const coins = { ...state.coins };
      const myId = state.myId;
      if (!myId) return;

      // Update time
      let newTime = state.timeRemaining - 100;
      if (newTime <= 0) {
        newTime = 0;
        const finalPlayers = Object.values(players).map(p => ({
          ...p,
          survived: p.role === 'SURVIVOR' && p.state === 'ALIVE'
        }));
        set({ 
          gameState: 'ENDED', 
          endReason: 'TIME_UP', 
          endPlayers: finalPlayers,
          timeRemaining: 0
        });
        clearInterval(interval);
        return;
      }

      // Bot AI
      Object.keys(players).forEach(id => {
        if (id === myId) return;
        const bot = players[id];
        if (bot.state === 'DEAD') return;

        const speed = 0.12;
        if (bot.role === 'MONSTER') {
          // Chase nearest survivor
          let nearest: any = null;
          let minDist = Infinity;
          Object.values(players).forEach(p => {
            if (p.id !== bot.id && p.role === 'SURVIVOR' && p.state === 'ALIVE') {
              const d = Math.sqrt((p.x - bot.x)**2 + (p.z - bot.z)**2);
              if (d < minDist) {
                minDist = d;
                nearest = p;
              }
            }
          });

          if (nearest) {
            const dx = nearest.x - bot.x;
            const dz = nearest.z - bot.z;
            const angle = Math.atan2(dx, dz);
            bot.x += Math.sin(angle) * speed;
            bot.z += Math.cos(angle) * speed;
            bot.rotation = angle;
            bot.animState = 'RUN';

            if (minDist < 1.5) {
              if (nearest.id === myId) {
                const newPlayers = { ...players };
                newPlayers[myId].state = 'DEAD';
                set({ players: newPlayers });
              } else {
                nearest.state = 'DEAD';
              }
            }
          }
        } else {
          // Survivor AI
          let monster: any = null;
          Object.values(players).forEach(p => {
            if (p.role === 'MONSTER') monster = p;
          });

          if (monster) {
            const dx = monster.x - bot.x;
            const dz = monster.z - bot.z;
            const dist = Math.sqrt(dx*dx + dz*dz);

            if (dist < 8) {
              const angle = Math.atan2(dx, dz) + Math.PI;
              bot.x += Math.sin(angle) * speed;
              bot.z += Math.cos(angle) * speed;
              bot.rotation = angle;
              bot.animState = 'RUN';
            } else {
              bot.rotation += (Math.random() - 0.5) * 0.2;
              bot.x += Math.sin(bot.rotation) * speed * 0.5;
              bot.z += Math.cos(bot.rotation) * speed * 0.5;
              bot.animState = 'WALK';
            }
            bot.x = Math.max(-24, Math.min(24, bot.x));
            bot.z = Math.max(-24, Math.min(24, bot.z));
          }
        }
      });

      // Spawn coins
      if (Math.random() < 0.05 && Object.keys(coins).length < 50) {
        const id = 'coin-' + Date.now();
        coins[id] = { id, x: (Math.random() - 0.5) * 40, y: 0.5, z: (Math.random() - 0.5) * 40 };
      }

      // Check if all survivors dead (including me)
      const survivorsList = Object.values(players).filter(p => p.role === 'SURVIVOR');
      const aliveSurvivors = survivorsList.filter(p => p.state === 'ALIVE');
      if (aliveSurvivors.length === 0) {
        const finalPlayers = Object.values(players).map(p => ({
          ...p,
          survived: p.role === 'SURVIVOR' && p.state === 'ALIVE'
        }));
        set({ 
          gameState: 'ENDED', 
          endReason: 'MONSTER_WINS', 
          endPlayers: finalPlayers,
          timeRemaining: 0
        });
        clearInterval(interval);
        return;
      }

      set({ timeRemaining: newTime, players, coins, botInterval: interval });
    }, 100);

    set({ botInterval: interval });
  },

  startGame: () => {
    const { socket } = get();
    if (socket) socket.emit('startGame');
  },

  updatePosition: (x, y, z, rotation, animState) => {
    const { socket, myId, players, isBotMode } = get();
    if (myId && players[myId]) {
      // Optimistic update - MUST call set() to trigger re-render for local player mesh
      const newPlayers = { ...players };
      newPlayers[myId] = {
        ...newPlayers[myId],
        x, y, z, rotation
      };
      if (animState) newPlayers[myId].animState = animState;
      
      set({ players: newPlayers });

      if (socket && !isBotMode) {
        socket.emit('updatePosition', { x, y, z, rotation, state: animState });
      }
    }
  },

  collectCoin: (id) => {
    const { socket, isBotMode, coins, myId, players } = get();
    if (isBotMode && myId && players[myId]) {
      const newCoins = { ...coins };
      if (newCoins[id]) {
        delete newCoins[id];
        const newPlayers = { ...players };
        newPlayers[myId].coins += 1;
        set({ coins: newCoins, players: newPlayers });
      }
    } else if (socket) {
      socket.emit('collectCoin', id);
    }
  },

  catchPlayer: (id) => {
    const { socket, isBotMode, players, myId } = get();
    if (isBotMode && myId && players[myId]) {
      const newPlayers = { ...players };
      if (newPlayers[id] && newPlayers[id].role === 'SURVIVOR') {
        newPlayers[id].state = 'DEAD';
        set({ players: newPlayers });
      }
    } else if (socket) {
      socket.emit('catchPlayer', id);
    }
  },

  revivePlayer: (id) => {
    const { socket, isBotMode, players, myId } = get();
    if (isBotMode && myId && players[myId]) {
      const newPlayers = { ...players };
      if (newPlayers[id] && newPlayers[id].state === 'DEAD') {
        newPlayers[id].state = 'ALIVE';
        set({ players: newPlayers });
      }
    } else if (socket) {
      socket.emit('revivePlayer', id);
    }
  },

  buyUpgrade: (type) => {
    const { socket, isBotMode, players, myId } = get();
    if (isBotMode && myId && players[myId]) {
      const newPlayers = { ...players };
      const me = newPlayers[myId];
      const cost = 5;
      if (me.coins >= cost) {
        me.coins -= cost;
        if (type === 'SPEED') me.speedLevel += 1;
        if (type === 'STAMINA') me.staminaLevel += 1;
        if (type === 'INSTANT_REVIVE') me.state = 'ALIVE';
        set({ players: newPlayers });
      }
    } else if (socket) {
      socket.emit('buyUpgrade', type);
    }
  },

  leaveGame: () => {
    const { socket, isBotMode, botInterval } = get();
    if (botInterval) clearInterval(botInterval);
    
    if (isBotMode) {
      set({ gameState: 'MENU', players: {}, coins: {}, myId: null, isBotMode: false, endReason: null, endPlayers: [], botInterval: null });
    } else if (socket) {
      socket.disconnect();
      set({ socket: null, gameState: 'MENU', players: {}, coins: {}, myId: null, endReason: null, endPlayers: [], botInterval: null });
    }
  },

  playAgain: () => {
    const { socket, isBotMode, botSettings, myId, players } = get();
    if (isBotMode) {
      // Restart bot game with same settings
      const name = myId ? players[myId]?.name : 'Player';
      get().startBotGame(botSettings, name);
    } else if (socket) {
      socket.emit('playAgain');
    }
  }
}));
