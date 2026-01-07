
import React, { useState, useEffect, useRef } from 'react';
import { GamePhase, GameLevel, GameType, GameState } from './types';
import { generateProceduralContent } from './constants';

declare const Peer: any;

// --- High-End Cinematic Sound Manager ---
const createSoundManager = () => {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new AudioContextClass();
  
  const resume = async () => {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  };

  const playTone = async (freq: number, type: OscillatorType, duration: number, volume: number = 0.1, ramp: boolean = true) => {
    await resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    if (ramp) {
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    } else {
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + duration);
    }
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  };

  return {
    click: () => playTone(800, 'square', 0.1, 0.04),
    toss: () => {
      for (let i = 0; i < 30; i++) {
        setTimeout(() => {
          const f = 150 + (i * 45);
          playTone(f, 'sine', 0.25, 0.05);
          if (i % 4 === 0) playTone(f * 1.2, 'triangle', 0.08, 0.02);
        }, i * 100);
      }
    },
    reveal: () => {
      playTone(150, 'sine', 1.2, 0.1);
      setTimeout(() => playTone(300, 'square', 0.6, 0.05), 100);
      setTimeout(() => playTone(600, 'sine', 1, 0.08), 200);
    },
    yay: () => {
      // High-energy celebratory arpeggio
      const freqs = [523.25, 659.25, 783.99, 1046.50]; // C Major
      freqs.forEach((f, i) => {
        setTimeout(() => playTone(f, 'triangle', 0.5, 0.07), i * 100);
      });
      setTimeout(() => playTone(1318.51, 'sine', 1.0, 0.05), 400);
    },
    success: () => {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        setTimeout(() => playTone(f, 'sine', 0.4, 0.06), i * 150);
      });
    },
    whoosh: async () => {
      await resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(40, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1500, ctx.currentTime + 0.4);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    }
  };
};

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>({
    phase: GamePhase.INTRO,
    p1Name: '',
    p2Name: '',
    winner: null,
    level: null,
    type: null,
    selectedContent: null,
    gridContent: [],
    isOnline: false,
    isHost: false,
    peerId: null,
    connected: false,
  });

  const [coinFlipping, setCoinFlipping] = useState(false);
  const [flipResult, setFlipResult] = useState<'HEADS' | 'TAILS' | null>(null);
  const [revealingIndex, setRevealingIndex] = useState<number | null>(null);
  const [joinId, setJoinId] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [status, setStatus] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);

  const peerRef = useRef<any>(null);
  const connRef = useRef<any>(null);
  const soundRef = useRef<any>(null);

  // Sync effect to clear transient states when phase reverts to TOSS (Next Round)
  useEffect(() => {
    if (gameState.phase === GamePhase.TOSS) {
      setFlipResult(null);
      setCoinFlipping(false);
      setRevealingIndex(null);
    }
    // Play celebratory sound on reveal
    if (gameState.phase === GamePhase.RESULT) {
      soundRef.current?.yay();
    }
  }, [gameState.phase]);

  const handleStart = () => {
    if (!soundRef.current) soundRef.current = createSoundManager();
    soundRef.current.success();
    setGameState(prev => ({ ...prev, phase: GamePhase.SETUP }));
  };

  const syncToPeer = (data: any) => {
    if (connRef.current && connRef.current.open) {
      connRef.current.send(data);
    }
  };

  const handleIncomingData = (data: any) => {
    if (data.type === 'SYNC_STATE') {
      setGameState(prev => ({ ...prev, ...data.payload }));
      if (data.payload.phase === GamePhase.RESULT) soundRef.current?.reveal();
    }
    if (data.type === 'COIN_FLIP') {
      setFlipResult(data.payload.result);
      setCoinFlipping(true);
      soundRef.current?.toss();
      setTimeout(() => setCoinFlipping(false), 3000);
    }
    if (data.type === 'REVEAL_CARD') {
      setRevealingIndex(data.payload.index);
      soundRef.current?.whoosh();
    }
  };

  const initMultiplayer = (host: boolean) => {
    if (!soundRef.current) soundRef.current = createSoundManager();
    soundRef.current.click();
    if (peerRef.current) peerRef.current.destroy();

    setStatus(host ? 'Opening Hub...' : 'Syncing Client...');
    setIsConnecting(true);

    const roomCode = Math.random().toString(36).substring(2, 6).toUpperCase();
    const actualId = host ? `DD-${roomCode}` : undefined;
    
    const peer = new Peer(actualId);
    peerRef.current = peer;

    peer.on('open', (id: string) => {
      setStatus(host ? 'Room Online' : 'Client Ready');
      setIsConnecting(false);
      setGameState(prev => ({ 
        ...prev, 
        peerId: id.replace('DD-', ''),
        isHost: host, 
        isOnline: true, 
        phase: GamePhase.MULTIPLAYER_LOBBY,
        p1Name: host ? (prev.p1Name || 'Host') : prev.p1Name,
        p2Name: !host ? (prev.p2Name || 'Guest') : prev.p2Name
      }));
    });

    peer.on('connection', (conn: any) => {
      connRef.current = conn;
      setupConnection(conn);
    });

    peer.on('error', (err: any) => {
      setIsConnecting(false);
      setStatus('Network Error');
      if (err.type === 'peer-unavailable') alert("Room not found.");
    });
  };

  const connectToPeer = () => {
    if (!soundRef.current) soundRef.current = createSoundManager();
    soundRef.current.click();
    if (!joinId) return;
    setStatus('Linking...');
    setIsConnecting(true);
    const conn = peerRef.current.connect(`DD-${joinId.toUpperCase()}`, { reliable: true });
    connRef.current = conn;
    setupConnection(conn);
  };

  const setupConnection = (conn: any) => {
    conn.on('open', () => {
      setIsConnecting(false);
      setStatus('Linked');
      soundRef.current?.success();
      setGameState(prev => {
        const newState = { ...prev, connected: true, phase: GamePhase.TOSS };
        if (!prev.isHost) conn.send({ type: 'SYNC_STATE', payload: { p2Name: prev.p2Name || 'Guest' } });
        else conn.send({ type: 'SYNC_STATE', payload: { p1Name: prev.p1Name || 'Host', phase: GamePhase.TOSS } });
        return newState;
      });
    });
    conn.on('data', handleIncomingData);
    conn.on('close', goOffline);
  };

  const goOffline = () => {
    if (peerRef.current) peerRef.current.destroy();
    setGameState(prev => ({
      ...prev,
      isOnline: false,
      connected: false,
      phase: prev.phase === GamePhase.MULTIPLAYER_LOBBY ? GamePhase.SETUP : prev.phase
    }));
  };

  const goHome = () => {
    if (peerRef.current) peerRef.current.destroy();
    setGameState({
      phase: GamePhase.SETUP,
      p1Name: '', p2Name: '', winner: null, level: null, type: null,
      selectedContent: null, gridContent: [], isOnline: false, isHost: false,
      peerId: null, connected: false,
    });
    setJoinId('');
    setStatus('');
    setIsConnecting(false);
    setFlipResult(null);
    setRevealingIndex(null);
    setCoinFlipping(false);
  };

  const handleCoinFlip = () => {
    if (coinFlipping) return;
    soundRef.current?.toss();
    const result = Math.random() > 0.5 ? 'HEADS' : 'TAILS';
    if (gameState.isOnline) syncToPeer({ type: 'COIN_FLIP', payload: { result } });
    setCoinFlipping(true);
    setFlipResult(null);
    setTimeout(() => {
      setFlipResult(result);
      setCoinFlipping(false);
      soundRef.current?.reveal();
      const winnerName = result === 'HEADS' ? (gameState.p1Name || 'P1') : (gameState.p2Name || 'P2');
      setGameState(prev => ({ ...prev, winner: winnerName }));
      if (gameState.isOnline) syncToPeer({ type: 'SYNC_STATE', payload: { winner: winnerName } });
      setTimeout(() => {
        setGameState(prev => ({ ...prev, phase: GamePhase.LEVEL }));
        if (gameState.isOnline) syncToPeer({ type: 'SYNC_STATE', payload: { phase: GamePhase.LEVEL } });
      }, 1500);
    }, 3000);
  };

  const selectLevel = (level: GameLevel) => {
    soundRef.current?.click();
    setGameState(prev => ({ ...prev, level, phase: GamePhase.CHOICE }));
    if (gameState.isOnline) syncToPeer({ type: 'SYNC_STATE', payload: { level, phase: GamePhase.CHOICE } });
  };

  const selectType = (type: GameType) => {
    soundRef.current?.click();
    const grid = generateProceduralContent(type, gameState.level!, 10);
    setGameState(prev => ({ ...prev, type, gridContent: grid, phase: GamePhase.GRID }));
    if (gameState.isOnline) syncToPeer({ type: 'SYNC_STATE', payload: { type, gridContent: grid, phase: GamePhase.GRID } });
  };

  const selectGridItem = (item: string, idx: number) => {
    if (revealingIndex !== null) return;
    soundRef.current?.whoosh();
    setRevealingIndex(idx);
    if (gameState.isOnline) syncToPeer({ type: 'REVEAL_CARD', payload: { index: idx } });
    setTimeout(() => {
      soundRef.current?.reveal();
      setGameState(prev => ({ ...prev, selectedContent: item, phase: GamePhase.RESULT }));
      if (gameState.isOnline) syncToPeer({ type: 'SYNC_STATE', payload: { selectedContent: item, phase: GamePhase.RESULT } });
      setRevealingIndex(null);
    }, 1000);
  };

  const resetGame = () => {
    if (soundRef.current) soundRef.current.click();
    
    const resetState = {
      phase: GamePhase.TOSS,
      winner: null,
      level: null,
      type: null,
      selectedContent: null,
      gridContent: [],
    };

    setGameState(prev => ({ ...prev, ...resetState }));

    if (gameState.isOnline) {
      syncToPeer({ type: 'SYNC_STATE', payload: resetState });
    }
  };

  const isMyTurn = () => {
    if (!gameState.isOnline) return true;
    if (!gameState.winner) return gameState.isHost;
    const myName = gameState.isHost ? (gameState.p1Name || 'Host') : (gameState.p2Name || 'Guest');
    return gameState.winner === myName;
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-2 md:p-4 relative select-none touch-manipulation bg-slate-950 text-slate-200 overflow-x-hidden">
      
      {/* Cinematic Intro Overlay */}
      {gameState.phase === GamePhase.INTRO && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950 px-6">
          <div className="text-center animate-scale-up max-w-full">
            <h1 className="text-6xl md:text-9xl font-neon font-bold text-white tracking-widest animate-flicker drop-shadow-[0_0_30px_#db2777]">DD</h1>
            <p className="mt-4 text-cyan-400 font-bold tracking-[0.4em] md:tracking-[1em] uppercase text-[8px] md:text-xs mb-10 md:mb-12 opacity-70">DAREDASH ENGINE</p>
            <button onClick={handleStart} className="px-8 md:px-10 py-3 border-2 border-cyan-400 text-cyan-400 font-neon text-[9px] md:text-[10px] tracking-[0.4em] rounded-full active:scale-90 shadow-[0_0_20px_rgba(34,211,238,0.3)]">ENTER</button>
          </div>
        </div>
      )}

      {/* Global Navigation */}
      {gameState.phase !== GamePhase.SETUP && gameState.phase !== GamePhase.INTRO && (
        <button onClick={goHome} className="fixed top-4 left-4 z-50 p-2 md:p-3 bg-slate-900/80 border-2 border-pink-500 rounded-xl text-pink-500 shadow-xl active:scale-90 transition-transform">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
        </button>
      )}

      <main className={`w-full max-w-5xl z-10 flex flex-col items-center pb-20 md:pb-24 ${gameState.phase === GamePhase.INTRO ? 'hidden' : 'block'}`}>
        
        {/* Header HUD */}
        <div className="text-center mb-6 md:mb-12 animate-scale-up px-4 w-full">
          <h1 className="text-4xl md:text-8xl font-neon font-bold tracking-tighter text-transparent bg-clip-text bg-gradient-to-br from-pink-400 via-yellow-400 to-cyan-400 drop-shadow-[0_0_10px_rgba(255,255,255,0.1)]">DAREDASH</h1>
          <div className="flex items-center justify-center gap-2 mt-1">
            <span className="h-[1px] w-6 md:w-12 bg-pink-500/40"></span>
            <p className="text-slate-500 font-bold tracking-[0.2em] md:tracking-[0.3em] uppercase text-[6px] md:text-[9px]">{gameState.isOnline ? 'GLOBAL SYNC' : 'OFFLINE MODE'}</p>
            <span className="h-[1px] w-6 md:w-12 bg-cyan-500/40"></span>
          </div>
        </div>

        {/* Phase: Setup */}
        {gameState.phase === GamePhase.SETUP && (
          <div className="flex flex-col items-center space-y-4 md:space-y-8 w-full max-w-[90vw] md:max-w-md bg-slate-900/50 backdrop-blur-3xl p-5 md:p-10 rounded-[2rem] border-2 border-slate-800 shadow-2xl animate-scale-up">
            <h2 className="text-base md:text-2xl font-neon text-white uppercase tracking-widest">IDENTITY</h2>
            <input
              type="text" placeholder="GHOST..." value={gameState.p1Name}
              onChange={(e) => setGameState(prev => ({ ...prev, p1Name: e.target.value }))}
              className="w-full bg-slate-800/40 border-2 border-cyan-500/20 focus:border-cyan-500 rounded-xl px-4 py-3 md:py-4 text-white font-neon outline-none text-xs md:text-lg"
            />
            <div className="w-full grid grid-cols-2 gap-2 md:gap-3">
              <button onClick={() => initMultiplayer(true)} className="py-3 md:py-4 border-2 border-pink-500 text-pink-500 rounded-xl font-neon text-[7px] md:text-xs tracking-widest active:scale-95">HOST</button>
              <button onClick={() => initMultiplayer(false)} className="py-3 md:py-4 border-2 border-cyan-500 text-cyan-400 rounded-xl font-neon text-[7px] md:text-xs tracking-widest active:scale-95">JOIN</button>
            </div>
            <button onClick={() => { if(!soundRef.current) soundRef.current = createSoundManager(); soundRef.current.click(); setGameState(prev => ({ ...prev, p1Name: prev.p1Name || 'P1', p2Name: 'P2', phase: GamePhase.TOSS, isOnline: false })); }} className="w-full py-3 md:py-4 bg-slate-800 text-white rounded-xl font-neon text-[8px] md:text-[9px] tracking-widest border border-slate-700 active:scale-95">LOCAL PLAY</button>
          </div>
        )}

        {/* Phase: Multiplayer Lobby */}
        {gameState.phase === GamePhase.MULTIPLAYER_LOBBY && (
          <div className="flex flex-col items-center space-y-5 md:space-y-6 bg-slate-900/50 backdrop-blur-3xl p-6 md:p-10 rounded-[2rem] border-2 border-slate-800 w-full max-w-[90vw] md:max-w-md mx-auto animate-scale-up">
            <h2 className="text-base md:text-lg font-neon text-white uppercase">{gameState.isHost ? 'BROADCASTING' : 'SCANNING'}</h2>
            <div className="text-center w-full space-y-4 md:space-y-5">
              <p className="text-slate-500 text-[7px] md:text-[8px] tracking-[0.3em] font-bold uppercase">ROOM FREQUENCY</p>
              {gameState.isHost ? (
                <button onClick={() => { navigator.clipboard.writeText(gameState.peerId!); setIsCopied(true); setTimeout(()=>setIsCopied(false),2000); }} className="w-full text-2xl md:text-5xl font-neon text-yellow-400 p-5 md:p-8 bg-slate-950 rounded-2xl border-2 border-yellow-400/30 lobby-pulse tracking-[0.2em] md:tracking-[0.3em] active:scale-95 transition-all uppercase">
                  {gameState.peerId || '....'}
                </button>
              ) : (
                <input type="text" placeholder="CODE" maxLength={4} value={joinId} onChange={(e) => setJoinId(e.target.value.toUpperCase())} className="w-full text-center text-xl md:text-4xl font-neon bg-slate-800 rounded-2xl p-4 md:p-6 text-yellow-400 border-2 border-slate-700 outline-none uppercase focus:border-cyan-400 transition-all"/>
              )}
              {!gameState.isHost && (
                <button onClick={connectToPeer} disabled={isConnecting} className={`w-full py-4 font-neon text-[9px] md:text-[10px] tracking-[0.2em] rounded-full transition-all active:scale-95 ${isConnecting ? 'bg-slate-700 text-slate-500' : 'bg-cyan-500 text-slate-950 shadow-xl'}`}>
                  {isConnecting ? 'LINKING...' : 'CONNECT'}
                </button>
              )}
              <p className={`text-[7px] md:text-[8px] font-bold uppercase tracking-widest ${status.includes('Error') ? 'text-red-500' : 'text-pink-500'}`}>
                {isCopied ? 'COPIED!' : status || 'READY'}
              </p>
            </div>
          </div>
        )}

        {/* Phase: Coin Toss */}
        {gameState.phase === GamePhase.TOSS && (
          <div className="flex flex-col items-center space-y-6 md:space-y-12 animate-scale-up w-full px-4">
            <div className="text-center w-full px-2">
              <h2 className="text-xl md:text-5xl font-neon text-white uppercase text-center flex items-center justify-center gap-2 md:gap-6 overflow-hidden">
                <span className="text-pink-500 drop-shadow-[0_0_10px_#db2777] truncate max-w-[40%]">{gameState.p1Name || 'P1'}</span> 
                <span className="text-slate-700 text-[8px] md:text-2xl font-bold tracking-tighter shrink-0">VS</span> 
                <span className="text-cyan-400 drop-shadow-[0_0_10px_#22d3ee] truncate max-w-[40%]">{gameState.p2Name || 'P2'}</span>
              </h2>
            </div>
            <div className={`coin-container w-28 h-28 md:w-56 md:h-56 ${isMyTurn() && !coinFlipping ? 'cursor-pointer active:scale-90' : 'opacity-40 grayscale pointer-events-none'} transition-all`} onClick={handleCoinFlip}>
              <div className={`coin ${coinFlipping ? (flipResult === 'HEADS' ? 'flip-heads' : 'flip-tails') : ''} ${flipResult ? (flipResult === 'HEADS' ? 'flip-heads' : 'flip-tails') : ''}`}>
                <div className="coin-face"><span className="text-pink-500 font-neon text-3xl md:text-7xl font-bold">1</span></div>
                <div className="coin-face coin-back"><span className="text-cyan-400 font-neon text-3xl md:text-7xl font-bold">2</span></div>
              </div>
            </div>
            {gameState.winner && !coinFlipping ? (
              <div className="text-center animate-scale-up space-y-1">
                <p className="text-slate-500 text-[7px] md:text-[10px] tracking-[0.3em] uppercase font-bold">TURN WINNER</p>
                <h3 className="text-xl md:text-6xl font-neon text-yellow-400 uppercase">👑 {gameState.winner}</h3>
              </div>
            ) : (
              isMyTurn() && !coinFlipping && <p className="text-yellow-400 font-neon text-[7px] md:text-xs tracking-[0.2em] animate-pulse">TAP TO COMMENCE TOSS</p>
            )}
          </div>
        )}

        {/* Phase: Level Select */}
        {gameState.phase === GamePhase.LEVEL && (
          <div className="flex flex-col items-center space-y-5 md:space-y-10 w-full max-w-5xl px-4 animate-scale-up">
            <h2 className="text-lg md:text-3xl font-neon text-white tracking-widest uppercase">{isMyTurn() ? 'INTENSITY' : 'WAITING'}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-8 w-full max-w-4xl">
              {[
                { id: GameLevel.CHILL, label: 'CHILL', color: 'border-cyan-500 text-cyan-400' },
                { id: GameLevel.SPICY, label: 'SPICY', color: 'border-yellow-500 text-yellow-400' },
                { id: GameLevel.EXTREME, label: 'EXTREME', color: 'border-pink-500 text-pink-500' },
              ].map(lvl => (
                <button key={lvl.id} disabled={!isMyTurn()} onClick={() => selectLevel(lvl.id)} className={`py-4 md:py-12 border-2 rounded-2xl bg-slate-900/60 font-neon transition-all ${isMyTurn() ? `${lvl.color} active:scale-95` : 'opacity-20 cursor-not-allowed'}`}>
                  <span className="text-base md:text-3xl">{lvl.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Phase: Truth or Dare Choice */}
        {gameState.phase === GamePhase.CHOICE && (
          <div className="flex flex-col items-center space-y-6 md:space-y-12 w-full max-w-4xl px-4 animate-scale-up">
            <h2 className="text-lg md:text-3xl font-neon text-white tracking-widest uppercase">{isMyTurn() ? 'SELECT FATE' : 'DECIDING...'}</h2>
            <div className="flex flex-col md:flex-row gap-3 md:gap-8 w-full">
              <button disabled={!isMyTurn()} onClick={() => selectType(GameType.TRUTH)} className="flex-1 py-10 md:py-24 border-2 border-cyan-400 rounded-2xl font-neon text-3xl md:text-6xl text-cyan-400 active:scale-95">TRUTH</button>
              <button disabled={!isMyTurn()} onClick={() => selectType(GameType.DARE)} className="flex-1 py-10 md:py-24 border-2 border-pink-500 rounded-2xl font-neon text-3xl md:text-6xl text-pink-500 active:scale-95">DARE</button>
            </div>
          </div>
        )}

        {/* Phase: Card Grid */}
        {gameState.phase === GamePhase.GRID && (
          <div className="flex flex-col items-center space-y-5 md:space-y-12 w-full px-4 animate-scale-up">
            <h2 className="text-lg md:text-3xl font-neon text-white tracking-widest uppercase">SCAN CARDS</h2>
            <div className="grid grid-cols-3 md:grid-cols-5 gap-2 md:gap-6 w-full max-w-4xl">
              {gameState.gridContent.map((item, idx) => (
                <button 
                  key={idx} 
                  disabled={!isMyTurn()} 
                  onClick={() => selectGridItem(item, idx)} 
                  className={`aspect-[3/4] rounded-xl bg-slate-900 border-2 relative overflow-hidden transition-all ${revealingIndex === idx ? 'animate-cinematic-pop border-pink-500' : 'border-slate-800'} active:scale-90 shadow-lg group`}
                >
                  <div className="absolute inset-0 flex items-center justify-center font-neon text-3xl md:text-6xl text-slate-600/50 animate-question">?</div>
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/40 to-transparent pointer-events-none"></div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Phase: Final Result Cinematic Overlay */}
        {gameState.phase === GamePhase.RESULT && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 md:p-6 bg-slate-950/98 backdrop-blur-3xl animate-in fade-in duration-500 overflow-y-auto">
            <div className="max-w-[90vw] md:max-w-md w-full bg-slate-900 border-2 border-yellow-400 rounded-[1.5rem] md:rounded-[2rem] p-5 md:p-12 text-center shadow-2xl relative overflow-hidden flex flex-col items-center">
              <div className="absolute inset-0 shimmer opacity-10 pointer-events-none"></div>
              <p className="text-slate-500 text-[6px] md:text-[9px] tracking-[0.2em] md:tracking-[0.3em] uppercase mb-3 md:mb-4 font-bold">CHALLENGE DATA</p>
              <div className="flex-1 flex items-center justify-center min-h-[100px] md:min-h-[120px] mb-6">
                <p className="text-lg md:text-3xl text-white font-bold italic leading-tight">"{gameState.selectedContent}"</p>
              </div>
              <button 
                onClick={resetGame} 
                className="relative z-10 w-full py-4 md:py-6 bg-yellow-400 text-slate-950 rounded-full font-neon text-[10px] md:text-sm tracking-[0.15em] md:tracking-[0.2em] active:scale-95 shadow-lg font-bold transition-all"
              >
                NEXT ROUND 🚀
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Global Status HUD */}
      <footer className="fixed bottom-4 w-full flex justify-center text-[6px] md:text-[9px] tracking-[0.1em] md:tracking-[0.2em] font-bold opacity-50 px-4">
        <div className="flex gap-3 md:gap-5 items-center bg-slate-900/90 backdrop-blur-2xl px-4 md:px-5 py-2 rounded-full border border-slate-800 shadow-2xl overflow-hidden">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className={`w-1.5 h-1.5 rounded-full ${gameState.connected || !gameState.isOnline ? 'bg-green-500 shadow-[0_0_8px_green]' : 'bg-red-500'}`}></div>
            <span className="uppercase">{gameState.isOnline ? (gameState.connected ? 'SYNCED' : 'PENDING') : 'LOCAL'}</span>
          </div>
          {gameState.peerId && <span className="text-slate-600 truncate max-w-[50px] md:max-w-none">RM: {gameState.peerId}</span>}
          <a href="mailto:kaustubhshende2024@gmail.com" className="text-slate-500 hover:text-white flex items-center gap-1 transition-colors shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
            SUPPORT
          </a>
        </div>
      </footer>
    </div>
  );
};

export default App;
