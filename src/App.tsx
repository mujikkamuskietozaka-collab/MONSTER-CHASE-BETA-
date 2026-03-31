import { useState, useEffect, useRef } from 'react';
import { useGameStore } from './store';
import Game from './Game';
import { Coins, HeartPulse, Zap, Activity, Trophy, Play, LogOut, LogIn, User as UserIcon, ShieldCheck } from 'lucide-react';
import { auth, googleProvider, signInWithPopup, signOut, onAuthStateChanged, db, doc, getDoc, setDoc, updateDoc, addDoc, collection, increment, serverTimestamp, onSnapshot, handleFirestoreError, OperationType } from './firebase';

function Profile() {
  const user = useGameStore(state => state.user);
  const profile = useGameStore(state => state.profile);
  const [isOpen, setIsOpen] = useState(false);

  if (!user || !profile) return null;

  return (
    <div className="relative">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-3 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 px-4 py-2 rounded-xl transition-colors"
      >
        <img src={user.photoURL || ''} alt="" className="w-8 h-8 rounded-full border border-neutral-600" />
        <span className="font-bold hidden sm:inline">{profile.displayName}</span>
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-2 w-64 bg-neutral-800 border border-neutral-700 rounded-xl shadow-2xl p-6 z-[100] animate-in fade-in slide-in-from-top-2">
          <div className="flex flex-col items-center mb-6">
            <img src={user.photoURL || ''} alt="" className="w-16 h-16 rounded-full border-2 border-red-500 mb-3" />
            <h3 className="font-black text-lg">{profile.displayName}</h3>
            <p className="text-neutral-500 text-xs">{user.email}</p>
          </div>

          <div className="space-y-3 mb-6">
            <div className="flex justify-between items-center bg-neutral-900 p-3 rounded-lg border border-neutral-700">
              <div className="flex items-center gap-2 text-yellow-500">
                <Coins className="w-4 h-4" />
                <span className="text-xs font-bold">COINS</span>
              </div>
              <span className="font-mono font-bold">{profile.coins}</span>
            </div>
            <div className="flex justify-between items-center bg-neutral-900 p-3 rounded-lg border border-neutral-700">
              <div className="flex items-center gap-2 text-orange-500">
                <Trophy className="w-4 h-4" />
                <span className="text-xs font-bold">BEST SCORE</span>
              </div>
              <span className="font-mono font-bold">{profile.highScore}</span>
            </div>
            <div className="bg-neutral-900 p-3 rounded-lg border border-neutral-700">
              <div className="flex items-center gap-2 text-blue-500 mb-2">
                <Zap className="w-4 h-4" />
                <span className="text-xs font-bold">SPEED LEVEL</span>
              </div>
              <div className="flex gap-1">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div 
                    key={i} 
                    className={`flex-1 h-1.5 rounded-full ${i < profile.speedLevel ? 'bg-blue-500' : 'bg-neutral-800'}`} 
                  />
                ))}
              </div>
            </div>
          </div>

          <button 
            onClick={() => signOut()}
            className="w-full bg-neutral-900 hover:bg-red-600/20 hover:text-red-400 text-neutral-400 font-bold py-2 rounded-lg transition-all flex items-center justify-center gap-2 border border-neutral-700 hover:border-red-500/50"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

function LoginScreen() {
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed:", error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
      <div className="max-w-md w-full bg-neutral-800 p-10 rounded-2xl shadow-2xl border border-neutral-700 text-center">
        <div className="w-20 h-20 bg-red-600/20 rounded-full flex items-center justify-center mx-auto mb-6 border-2 border-red-500/30">
          <ShieldCheck className="w-10 h-10 text-red-500" />
        </div>
        <h1 className="text-4xl font-black mb-2 text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-orange-500">
          MONSTER CHASE
        </h1>
        <p className="text-neutral-400 mb-10">Sign in to save your progress and compete on the leaderboard.</p>
        
        <button 
          onClick={handleLogin}
          disabled={loading}
          className="w-full bg-white hover:bg-neutral-100 text-black font-black py-4 px-6 rounded-xl transition-all flex items-center justify-center gap-4 text-lg shadow-lg hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
        >
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/action/google.svg" alt="" className="w-6 h-6" />
          {loading ? 'SIGNING IN...' : 'CONTINUE WITH GOOGLE'}
        </button>
        
        <p className="mt-8 text-xs text-neutral-500">
          By continuing, you agree to our Terms of Service and Privacy Policy.
        </p>
      </div>
    </div>
  );
}

function Menu() {
  const profile = useGameStore(state => state.profile);
  const buyPersistentUpgrade = useGameStore(state => state.buyPersistentUpgrade);
  const [mode, setMode] = useState<'MAIN' | 'BOT_CONFIG' | 'SHOP'>('MAIN');
  const [botCount, setBotCount] = useState(5);
  const [botRole, setBotRole] = useState<'MONSTER' | 'SURVIVOR'>('SURVIVOR');
  
  const connect = useGameStore(state => state.connect);
  const startBotGame = useGameStore(state => state.startBotGame);

  if (mode === 'SHOP') {
    const nextSpeedCost = profile ? (profile.speedLevel + 1) * 10 : 0;
    const canAffordSpeed = profile ? profile.coins >= nextSpeedCost : false;

    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
        <div className="max-w-md w-full bg-neutral-800 p-8 rounded-xl shadow-2xl border border-neutral-700">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <Zap className="w-6 h-6 text-yellow-500" />
              Upgrade Shop
            </h2>
            <div className="flex items-center gap-2 bg-neutral-900 px-3 py-1 rounded-full border border-neutral-700">
              <Coins className="w-4 h-4 text-yellow-500" />
              <span className="font-mono font-bold">{profile?.coins}</span>
            </div>
          </div>

          <div className="space-y-4 mb-8">
            <div className="bg-neutral-900 p-6 rounded-xl border border-neutral-700 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-lg">Movement Speed</h3>
                <p className="text-sm text-neutral-500">Increases base speed by 10% per level.</p>
                <div className="flex gap-1 mt-3">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div 
                      key={i} 
                      className={`w-2 h-4 rounded-sm ${i < (profile?.speedLevel || 0) ? 'bg-red-500' : 'bg-neutral-800'}`} 
                    />
                  ))}
                </div>
              </div>
              <button 
                onClick={() => buyPersistentUpgrade('SPEED')}
                disabled={!canAffordSpeed || (profile?.speedLevel || 0) >= 10}
                className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 transition-all ${canAffordSpeed ? 'bg-red-600/10 border-red-500 text-red-500 hover:bg-red-600 hover:text-white' : 'bg-neutral-800 border-neutral-700 text-neutral-500'}`}
              >
                <span className="text-xs font-black mb-1">UPGRADE</span>
                <span className="font-bold flex items-center gap-1">
                  <Coins className="w-4 h-4" />
                  {nextSpeedCost}
                </span>
              </button>
            </div>
          </div>

          <button 
            onClick={() => setMode('MAIN')}
            className="w-full bg-neutral-700 hover:bg-neutral-600 text-white font-bold py-3 px-4 rounded-lg transition-colors"
          >
            Back to Menu
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'BOT_CONFIG') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
        <div className="max-w-md w-full bg-neutral-800 p-8 rounded-xl shadow-2xl border border-neutral-700">
          <h2 className="text-2xl font-bold mb-6 text-center">Bot Game Setup</h2>
          
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-neutral-300 mb-2 flex justify-between">
                Number of Bots
                <span className="text-red-500 font-bold">{botCount}</span>
              </label>
              <input 
                type="range" 
                min="1" 
                max="10" 
                value={botCount}
                onChange={(e) => setBotCount(parseInt(e.target.value))}
                className="w-full h-2 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-red-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-neutral-300 mb-2">Your Role</label>
              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={() => setBotRole('SURVIVOR')}
                  className={`py-3 rounded-lg font-bold border-2 transition-all ${botRole === 'SURVIVOR' ? 'bg-blue-600/20 border-blue-500 text-blue-400' : 'bg-neutral-900 border-neutral-700 text-neutral-500'}`}
                >
                  Survivor
                </button>
                <button 
                  onClick={() => setBotRole('MONSTER')}
                  className={`py-3 rounded-lg font-bold border-2 transition-all ${botRole === 'MONSTER' ? 'bg-red-600/20 border-red-500 text-red-400' : 'bg-neutral-900 border-neutral-700 text-neutral-500'}`}
                >
                  Monster
                </button>
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <button 
                onClick={() => setMode('MAIN')}
                className="flex-1 bg-neutral-700 hover:bg-neutral-600 text-white font-bold py-3 px-4 rounded-lg transition-colors"
              >
                Back
              </button>
              <button 
                onClick={() => startBotGame({ count: botCount, role: botRole }, profile?.displayName || 'Player')}
                className="flex-[2] bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5" />
                Start Game
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
      <div className="max-w-md w-full bg-neutral-800 p-8 rounded-xl shadow-2xl border border-neutral-700">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h1 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-red-500 to-orange-500">
              MONSTER CHASE
            </h1>
            <p className="text-neutral-400">Survive. Collect. Escape.</p>
          </div>
          <Profile />
        </div>
        
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <button 
              onClick={() => connect(profile?.displayName || 'Player')}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-4 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-lg shadow-lg"
            >
              <Activity className="w-6 h-6" />
              Online Game
            </button>
            
            <button 
              onClick={() => setMode('BOT_CONFIG')}
              className="w-full bg-neutral-700 hover:bg-neutral-600 text-white font-bold py-4 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-lg shadow-lg"
            >
              <Zap className="w-6 h-6" />
              Game with Bots
            </button>

            <button 
              onClick={() => setMode('SHOP')}
              className="w-full bg-neutral-800 hover:bg-neutral-700 text-white font-bold py-4 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-lg border border-neutral-700"
            >
              <Coins className="w-6 h-6 text-yellow-500" />
              Upgrade Shop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Lobby() {
  const players = useGameStore(state => state.players);
  const startGame = useGameStore(state => state.startGame);
  const leaveGame = useGameStore(state => state.leaveGame);
  const playerList = Object.values(players);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
      <div className="max-w-md w-full bg-neutral-800 p-8 rounded-xl shadow-2xl border border-neutral-700">
        <h2 className="text-2xl font-bold mb-6 flex items-center justify-between">
          Lobby
          <span className="text-sm font-normal text-neutral-400">{playerList.length} / 10 Players</span>
        </h2>
        
        <div className="bg-neutral-900 rounded-lg p-4 mb-6 min-h-[200px] max-h-[300px] overflow-y-auto border border-neutral-700">
          {playerList.map(p => (
            <div key={p.id} className="flex items-center gap-3 py-2 border-b border-neutral-800 last:border-0">
              <div className="w-2 h-2 rounded-full bg-green-500"></div>
              <span className="font-medium">{p.name}</span>
            </div>
          ))}
          {playerList.length === 0 && (
            <div className="text-neutral-500 text-center py-8">Waiting for players...</div>
          )}
        </div>

        <div className="flex gap-3">
          <button 
            onClick={leaveGame}
            className="flex-1 bg-neutral-700 hover:bg-neutral-600 text-white font-bold py-3 px-4 rounded-lg transition-colors"
          >
            Leave
          </button>
          <button 
            onClick={startGame}
            disabled={playerList.length < 2}
            className="flex-[2] bg-red-600 hover:bg-red-700 disabled:bg-neutral-700 disabled:text-neutral-500 text-white font-bold py-3 px-4 rounded-lg transition-colors"
          >
            Start Game
          </button>
        </div>
        {playerList.length < 2 && (
          <p className="text-center text-sm text-neutral-500 mt-4">Need at least 2 players to start</p>
        )}
      </div>
    </div>
  );
}

function PlayOverlay() {
  const [canPlay, setCanPlay] = useState(false);
  const [error, setError] = useState(false);
  const leaveGame = useGameStore(state => state.leaveGame);

  useEffect(() => {
    const timer = setTimeout(() => setCanPlay(true), 1500);
    
    const handleError = () => setError(true);
    document.addEventListener('pointerlockerror', handleError);
    
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerlockerror', handleError);
    };
  }, []);

  return (
    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-auto z-50">
      <button 
        id="play-button"
        disabled={!canPlay}
        onClick={() => {
          setError(false);
          window.dispatchEvent(new Event('request-pointer-lock'));
        }}
        className={`bg-red-600 hover:bg-red-500 text-white font-black text-2xl py-6 px-12 rounded-2xl shadow-2xl border-4 border-red-500/50 transition-all flex items-center gap-4 ${canPlay ? 'hover:scale-105 active:scale-95' : 'opacity-50 cursor-not-allowed'}`}
      >
        <Play className="w-8 h-8" />
        {canPlay ? 'CLICK TO PLAY' : 'WAIT...'}
      </button>
      
      {error ? (
        <div className="mt-6 text-center max-w-md">
          <p className="text-red-400 font-bold text-lg mb-2">Unable to lock pointer.</p>
          <p className="text-neutral-300">
            If you are viewing this in a preview iframe, please <strong>open the app in a new tab</strong> to play.
          </p>
        </div>
      ) : (
        <p className="text-neutral-400 mt-6 text-lg text-center max-w-md">
          {canPlay ? 'Clicking will lock your mouse pointer to the game.' : 'Browser requires a short delay before relocking.'}
        </p>
      )}

      <button 
        onClick={leaveGame}
        className="mt-12 text-neutral-500 hover:text-white transition-colors underline underline-offset-4"
      >
        Leave Game
      </button>
    </div>
  );
}

function HUD() {
  const timeRemaining = useGameStore(state => state.timeRemaining);
  const myId = useGameStore(state => state.myId);
  const players = useGameStore(state => state.players);
  const profile = useGameStore(state => state.profile);
  const buyUpgrade = useGameStore(state => state.buyUpgrade);
  const leaveGame = useGameStore(state => state.leaveGame);
  
  const me = myId ? players[myId] : null;
  const isLocked = useGameStore(state => state.isLocked);
  
  if (!me) return null;

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Top Bar */}
      <div className="absolute top-0 left-0 right-0 p-6 flex justify-between items-start">
        <div className="flex gap-4">
          <div className="bg-neutral-900/80 backdrop-blur border border-neutral-700 text-white px-6 py-3 rounded-xl flex items-center gap-3 shadow-lg">
            <div className={`w-3 h-3 rounded-full ${me.role === 'MONSTER' ? 'bg-red-500' : 'bg-blue-500'} animate-pulse`} />
            <span className="font-black tracking-wider">{me.role}</span>
          </div>
          {me.role === 'SURVIVOR' && (
            <div className="bg-neutral-900/80 backdrop-blur border border-neutral-700 text-yellow-400 px-6 py-3 rounded-xl flex items-center gap-3 shadow-lg">
              <Coins className="w-5 h-5" />
              <span className="font-black text-xl">{me.coins}</span>
            </div>
          )}
        </div>
        
        <div className="flex gap-4">
          <div className="bg-neutral-900/80 backdrop-blur border border-neutral-700 text-white px-8 py-3 rounded-xl shadow-lg">
            <span className="font-mono text-2xl font-bold">{formatTime(timeRemaining)}</span>
          </div>
          <button 
            onClick={leaveGame}
            className="bg-neutral-900/80 backdrop-blur border border-neutral-700 hover:bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 transition-colors pointer-events-auto"
          >
            <LogOut className="w-5 h-5" />
            <span className="font-bold hidden sm:inline">Exit</span>
          </button>
        </div>
      </div>

      {/* Upgrades (Survivors only) */}
      {me.role === 'SURVIVOR' && me.state === 'ALIVE' && (
        <div className="absolute bottom-6 left-6 flex gap-3 pointer-events-auto">
          <button 
            onClick={() => buyUpgrade('SPEED')}
            disabled={me.coins < 3 || me.speedLevel >= (profile?.speedLevel || 0) + 3}
            className="bg-neutral-900/80 backdrop-blur border border-neutral-700 hover:border-blue-500 disabled:opacity-50 text-white p-4 rounded-xl flex flex-col items-center gap-2 transition-all"
          >
            <Zap className="w-6 h-6 text-blue-400" />
            <span className="text-xs font-bold">SPEED (3)</span>
            <div className="flex gap-1 mt-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className={`w-2 h-2 rounded-full ${i < (me.speedLevel - (profile?.speedLevel || 0)) ? 'bg-blue-500' : 'bg-neutral-700'}`} />
              ))}
            </div>
          </button>
          <button 
            onClick={() => buyUpgrade('STAMINA')}
            disabled={me.coins < 3 || me.staminaLevel >= 3}
            className="bg-neutral-900/80 backdrop-blur border border-neutral-700 hover:border-green-500 disabled:opacity-50 text-white p-4 rounded-xl flex flex-col items-center gap-2 transition-all"
          >
            <Activity className="w-6 h-6 text-green-400" />
            <span className="text-xs font-bold">STAMINA (3)</span>
            <div className="flex gap-1 mt-1">
              {[1,2,3].map(i => (
                <div key={i} className={`w-2 h-2 rounded-full ${i <= me.staminaLevel ? 'bg-green-500' : 'bg-neutral-700'}`} />
              ))}
            </div>
          </button>
        </div>
      )}

      {/* Dead Screen */}
      {me.state === 'DEAD' && (
        <div className="absolute inset-0 bg-red-950/80 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-auto">
          <h2 className="text-6xl font-black text-red-500 mb-4 tracking-widest">YOU DIED</h2>
          <p className="text-xl text-neutral-300 mb-12">Wait for a revive or use coins.</p>
          
          <div className="flex gap-4">
            <button 
              onClick={() => buyUpgrade('INSTANT_REVIVE')}
              disabled={me.coins < 5}
              className="bg-yellow-600 hover:bg-yellow-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white font-bold py-4 px-8 rounded-xl flex items-center gap-3 transition-colors"
            >
              <HeartPulse className="w-6 h-6" />
              Revive Instantly (5 Coins)
            </button>
            <button 
              onClick={leaveGame}
              className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold py-4 px-8 rounded-xl flex items-center gap-3 transition-colors"
            >
              <LogOut className="w-6 h-6" />
              Return to Menu
            </button>
          </div>
        </div>
      )}

      {/* Controls Help */}
      {me.state === 'ALIVE' && (
        <div className="absolute bottom-6 right-6 bg-neutral-900/80 backdrop-blur border border-neutral-700 text-neutral-400 p-4 rounded-xl text-sm">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <span>WASD</span><span className="text-white text-right">Move</span>
            <span>Mouse</span><span className="text-white text-right">Look</span>
            <span>Shift</span><span className="text-white text-right">Sprint</span>
            <span>Space</span><span className="text-white text-right">{me.role === 'MONSTER' ? 'Catch' : 'Revive'}</span>
            <span>Esc</span><span className="text-white text-right">Unlock Mouse</span>
          </div>
        </div>
      )}

      {/* Play Overlay */}
      {me.state === 'ALIVE' && !isLocked && <PlayOverlay />}
    </div>
  );
}

function EndScreen() {
  const endReason = useGameStore(state => state.endReason);
  const endPlayers = useGameStore(state => state.endPlayers);
  const leaveGame = useGameStore(state => state.leaveGame);

  let title = 'GAME OVER';
  let titleColor = 'text-white';

  if (endReason === 'MONSTER_WINS') {
    title = 'MONSTER WINS';
    titleColor = 'text-red-500';
  } else if (endReason === 'SURVIVORS_WIN' || endReason === 'TIME_UP') {
    title = endReason === 'TIME_UP' ? 'TIME UP - SURVIVORS WIN' : 'SURVIVORS WIN';
    titleColor = 'text-blue-500';
  }

  // Sort players: Survivors who survived first, then by coins
  const sortedPlayers = [...endPlayers].sort((a, b) => {
    if (a.role === 'MONSTER') return 1;
    if (b.role === 'MONSTER') return -1;
    if (a.survived && !b.survived) return -1;
    if (!a.survived && b.survived) return 1;
    return b.coins - a.coins;
  });

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-900 text-white p-4">
      <div className="max-w-2xl w-full bg-neutral-800 p-8 rounded-xl shadow-2xl border border-neutral-700">
        <h1 className={`text-5xl font-black text-center mb-8 ${titleColor}`}>
          {title}
        </h1>
        
        <div className="bg-neutral-900 rounded-xl overflow-hidden border border-neutral-700 mb-8">
          <table className="w-full text-left">
            <thead className="bg-neutral-950">
              <tr>
                <th className="px-6 py-4 font-bold text-neutral-400">Player</th>
                <th className="px-6 py-4 font-bold text-neutral-400">Role</th>
                <th className="px-6 py-4 font-bold text-neutral-400 text-right">Coins</th>
                <th className="px-6 py-4 font-bold text-neutral-400 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {sortedPlayers.map((p, i) => (
                <tr key={p.id} className={i === 0 ? 'bg-neutral-800/50' : ''}>
                  <td className="px-6 py-4 font-medium flex items-center gap-3">
                    {i === 0 && p.role === 'SURVIVOR' && <Trophy className="w-4 h-4 text-yellow-500" />}
                    {p.name}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${p.role === 'MONSTER' ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'}`}>
                      {p.role}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right font-mono text-yellow-400">{p.coins}</td>
                  <td className="px-6 py-4 text-right">
                    {p.role === 'MONSTER' ? '-' : (
                      <span className={p.survived ? 'text-green-400' : 'text-red-400'}>
                        {p.survived ? 'Survived' : 'Dead'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-center gap-4">
          <button 
            onClick={() => useGameStore.getState().playAgain()}
            className="bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-8 rounded-lg transition-colors flex items-center gap-2"
          >
            <Play className="w-5 h-5" />
            Play Again
          </button>
          <button 
            onClick={leaveGame}
            className="bg-neutral-700 hover:bg-neutral-600 text-white font-bold py-3 px-8 rounded-lg transition-colors flex items-center gap-2"
          >
            <LogOut className="w-5 h-5" />
            Return to Menu
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const gameState = useGameStore(state => state.gameState);
  const user = useGameStore(state => state.user);
  const profile = useGameStore(state => state.profile);
  const isAuthReady = useGameStore(state => state.isAuthReady);
  const setUser = useGameStore(state => state.setUser);
  const setProfile = useGameStore(state => state.setProfile);
  const setAuthReady = useGameStore(state => state.setAuthReady);
  const myId = useGameStore(state => state.myId);
  const endPlayers = useGameStore(state => state.endPlayers);
  const endReason = useGameStore(state => state.endReason);

  // Track previous state to detect game end
  const prevGameState = useRef(gameState);

  useEffect(() => {
    if (prevGameState.current === 'PLAYING' && gameState === 'ENDED' && user && profile) {
      const myResult = endPlayers.find(p => p.id === myId);
      if (myResult) {
        const coinsEarned = Number(myResult.coins) || 0;
        const gameDuration = useGameStore.getState().isBotMode ? 180 : 300;
        const timeRemainingSec = useGameStore.getState().timeRemaining / 1000;
        
        const sessionData = {
          uid: user.uid,
          score: coinsEarned * 10,
          coinsCollected: coinsEarned,
          duration: Math.max(0, gameDuration - timeRemainingSec),
          timestamp: serverTimestamp()
        };

        // Save session
        addDoc(collection(db, 'sessions'), sessionData)
          .catch(e => handleFirestoreError(e, OperationType.CREATE, 'sessions'));

        // Update profile
        const userRef = doc(db, 'users', user.uid);
        const updates: any = {
          coins: increment(coinsEarned),
          lastSeen: serverTimestamp()
        };

        // Update high score if this game's score is higher
        if (coinsEarned * 10 > (profile.highScore || 0)) {
          updates.highScore = coinsEarned * 10;
        }

        updateDoc(userRef, updates)
          .catch(e => handleFirestoreError(e, OperationType.UPDATE, `users/${user.uid}`));
      }
    }
    prevGameState.current = gameState;
  }, [gameState, user, profile, endPlayers, myId]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const userRef = doc(db, 'users', firebaseUser.uid);
        
        // Setup real-time profile listener
        const unsubProfile = onSnapshot(userRef, (docSnap) => {
          if (docSnap.exists()) {
            setProfile(docSnap.data() as any);
          } else {
            // Create initial profile
            const newProfile = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || 'Player',
              email: firebaseUser.email || '',
              coins: 0,
              highScore: 0,
              speedLevel: 0,
              createdAt: serverTimestamp(),
              lastSeen: serverTimestamp()
            };
            setDoc(userRef, newProfile).catch(e => handleFirestoreError(e, OperationType.WRITE, `users/${firebaseUser.uid}`));
            setProfile(newProfile as any);
          }
        }, (error) => handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`));

        setAuthReady(true);
        return () => unsubProfile();
      } else {
        setProfile(null);
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  if (!isAuthReady) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-neutral-900">
        <div className="w-12 h-12 border-4 border-red-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <div className="w-full h-screen overflow-hidden bg-black font-sans selection:bg-red-500/30">
      {gameState === 'MENU' && <Menu />}
      {gameState === 'WAITING' && <Lobby />}
      {gameState === 'PLAYING' && (
        <>
          <Game />
          <HUD />
        </>
      )}
      {gameState === 'ENDED' && <EndScreen />}
    </div>
  );
}
