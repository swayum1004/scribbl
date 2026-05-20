import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Users, Layers, Play, RefreshCw, LogOut, Info } from 'lucide-react';
import PlayerList from './components/PlayerList';
import ChatBox from './components/ChatBox';
import GameCanvas from './components/GameCanvas';

export default function App() {
  const [username, setUsername] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [joined, setJoined] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Live Game State
  const [players, setPlayers] = useState([]);
  const [gameStatus, setGameStatus] = useState('LOBBY'); // LOBBY, DRAWING, ROUND_OVER, GAME_OVER
  const [drawer, setDrawer] = useState(null);
  const [word, setWord] = useState('');
  const [round, setRound] = useState(0);
  const [maxRounds, setMaxRounds] = useState(3);
  const [timer, setTimer] = useState(0);
  const [messages, setMessages] = useState([]);

  const socketRef = useRef(null);

  // Auto-generate room code helper
  const generateRoomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid ambiguous chars
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setRoomCode(code);
  };

  // Join or Create room handler
  const handleJoin = (e) => {
    e.preventDefault();
    if (!username.trim()) {
      setErrorMsg('Please enter a username.');
      return;
    }
    if (!roomCode.trim()) {
      setErrorMsg('Please enter or generate a room code.');
      return;
    }

    const cleanUsername = username.trim();
    const cleanRoomCode = roomCode.trim().toUpperCase();

    // Establish WebSocket Connection
    const wsUrl = `ws://${window.location.hostname}:8000/ws/${cleanRoomCode}/${cleanUsername}`;
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setJoined(true);
      setErrorMsg('');
      setMessages([]);
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);

      switch (message.type) {
        case 'game_state':
          const { players, game_status, drawer, word, round, max_rounds, timer } = message.data;
          setPlayers(players);
          setGameStatus(game_status);
          setDrawer(drawer);
          setWord(word);
          setRound(round);
          setMaxRounds(max_rounds);
          setTimer(timer);
          break;

        case 'chat':
          setMessages((prev) => [...prev, message.data]);
          break;

        case 'error':
          setErrorMsg(message.data);
          ws.close();
          setJoined(false);
          break;

        default:
          break;
      }
    };

    ws.onclose = () => {
      setJoined(false);
      setPlayers([]);
      setDrawer(null);
      setGameStatus('LOBBY');
    };

    ws.onerror = (err) => {
      console.error("WebSocket Error:", err);
      setErrorMsg('Could not connect to game server.');
      setJoined(false);
    };
  };

  const handleSendMessage = (text) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'chat',
        data: text
      }));
    }
  };

  const handleStartGame = () => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({
        type: 'start_game'
      }));
    }
  };

  const handleLeave = () => {
    if (socketRef.current) {
      socketRef.current.close();
    }
    setJoined(false);
  };

  // Find local user status
  const localPlayer = players.find(p => p.username === username);
  const isHost = localPlayer?.is_host || false;
  const isDrawer = drawer === username;

  // Render Join Lobby screen
  if (!joined) {
    return (
      <div className="app-container">
        <div 
          className="glass-panel animate-slideup" 
          style={{ 
            width: '100%', 
            maxWidth: '460px', 
            padding: '40px', 
            display: 'flex', 
            flexDirection: 'column', 
            gap: '28px',
            border: '1px solid rgba(255, 255, 255, 0.12)'
          }}
        >
          {/* Logo Title */}
          <div style={{ textAlign: 'center' }}>
            <h1 
              className="glow-purple" 
              style={{ 
                fontSize: '2.5rem', 
                background: 'var(--accent-gradient)', 
                WebkitBackgroundClip: 'text', 
                WebkitTextFillColor: 'transparent',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              ScribblAir <Sparkles size={28} style={{ stroke: 'var(--accent-purple)' }} />
            </h1>
            <p style={{ color: 'rgba(255, 255, 255, 0.5)', marginTop: '8px', fontSize: '0.9rem' }}>
              Multiplayer Skribbl Game Powered by Hand Gestures
            </p>
          </div>

          <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Username field */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', fontWeight: '500', color: 'rgba(255,255,255,0.7)' }}>Username</label>
              <input
                type="text"
                required
                maxLength={14}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your name"
                style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  color: 'white',
                  fontSize: '0.95rem',
                  outline: 'none',
                }}
              />
            </div>

            {/* Room code field */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', fontWeight: '500', color: 'rgba(255,255,255,0.7)' }}>Room Code</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  maxLength={5}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="LOBBY CODE"
                  style={{
                    flexGrow: 1,
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    color: 'white',
                    fontSize: '0.95rem',
                    outline: 'none',
                    letterSpacing: '3px',
                    textAlign: 'center',
                    fontWeight: '700'
                  }}
                />
                <button
                  type="button"
                  onClick={generateRoomCode}
                  className="btn-secondary"
                  style={{
                    borderRadius: '10px',
                    padding: '0 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                  title="Generate Room Code"
                >
                  <RefreshCw size={16} />
                </button>
              </div>
            </div>

            {errorMsg && (
              <div style={{ color: 'var(--error-color)', fontSize: '0.85rem', textAlign: 'center' }}>
                ⚠️ {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              style={{
                borderRadius: '10px',
                padding: '14px',
                fontSize: '1rem',
                marginTop: '10px'
              }}
            >
              Enter Game Lobby
            </button>
          </form>

          {/* Quick instructions panel */}
          <div className="glass-panel-light" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', fontWeight: '600' }}>
              <Info size={16} style={{ color: 'var(--accent-blue)' }} />
              Quick Gesture Guide
            </div>
            <ul style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <li>☝️ <strong>Index Finger Up</strong>: Draw on canvas</li>
              <li>🖐️ <strong>Open Palm</strong>: Toggle Circular Menu</li>
              <li>✌️ <strong>Index & Middle Up</strong>: Erase mode</li>
              <li>✊ <strong>Closed Fist</strong>: Stop drawing (Hover Mode)</li>
            </ul>
          </div>
        </div>
      </div>
    );
  }

  // Render Game Board screen
  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      
      {/* Top Header Bar */}
      <header 
        className="glass-panel" 
        style={{ 
          margin: '12px 16px 6px 16px', 
          padding: '12px 24px', 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          background: 'rgba(18, 18, 29, 0.5)',
          borderRadius: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <h2 style={{ fontSize: '1.4rem', background: 'var(--accent-gradient)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', display: 'flex', alignItems: 'center', gap: '6px' }}>
            ScribblAir
          </h2>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div className="glass-panel-light" style={{ padding: '4px 10px', fontSize: '0.8rem', fontWeight: '600' }}>
              Room: <span style={{ color: 'var(--accent-blue)', letterSpacing: '1px' }}>{roomCode}</span>
            </div>
            {gameStatus !== 'LOBBY' && (
              <div className="glass-panel-light" style={{ padding: '4px 10px', fontSize: '0.8rem', fontWeight: '600' }}>
                Round {round}/{maxRounds}
              </div>
            )}
          </div>
        </div>

        {/* Word Display Area */}
        <div style={{ textAlign: 'center' }}>
          {gameStatus === 'DRAWING' ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
              <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: '2px' }}>
                {isDrawer ? 'Your Secret Word' : `${drawer}'s Drawing`}
              </span>
              <span 
                style={{ 
                  fontSize: '1.5rem', 
                  fontWeight: '700', 
                  letterSpacing: '5px', 
                  color: isDrawer ? 'var(--accent-purple)' : '#ffffff',
                  fontFamily: 'monospace',
                  textTransform: 'uppercase'
                }}
              >
                {word}
              </span>
            </div>
          ) : gameStatus === 'ROUND_OVER' ? (
            <div style={{ color: 'var(--warning-color)', fontWeight: '600', fontSize: '1.1rem' }}>
              Reviewing Scoreboard... Word was: <span style={{ textTransform: 'uppercase', letterSpacing: '1px' }}>{word}</span>
            </div>
          ) : gameStatus === 'GAME_OVER' ? (
            <div style={{ color: 'var(--success-color)', fontWeight: '700', fontSize: '1.2rem', textTransform: 'uppercase', letterSpacing: '1px' }}>
              🏆 Match Finished! 🏆
            </div>
          ) : (
            <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.9rem' }}>
              Waiting in Lobby...
            </div>
          )}
        </div>

        {/* Timer & Connection Action */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {gameStatus === 'DRAWING' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: '700', color: timer <= 10 ? 'var(--error-color)' : '#ffffff', minWidth: '32px', textAlign: 'right' }}>
                ⏱️ {timer}s
              </div>
            </div>
          )}
          <button
            onClick={handleLeave}
            className="btn-secondary"
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.8rem'
            }}
          >
            <LogOut size={14} />
            Leave
          </button>
        </div>
      </header>

      {/* Main Row Dashboard container */}
      <div 
        style={{ 
          flexGrow: 1, 
          display: 'grid', 
          gridTemplateColumns: '260px 1fr 340px', 
          gap: '12px', 
          margin: '6px 16px 16px 16px',
          overflow: 'hidden'
        }}
      >
        
        {/* Left Side: Players List */}
        <div style={{ height: '100%', overflow: 'hidden' }}>
          <PlayerList players={players} drawerUsername={drawer} />
        </div>

        {/* Middle Area: Game Canvas */}
        <div 
          style={{ 
            height: '100%', 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            justifyContent: 'center',
            gap: '12px'
          }}
        >
          {gameStatus === 'LOBBY' ? (
            // LOBBY CARD (Waiting for host to start)
            <div 
              className="glass-panel animate-slideup" 
              style={{ 
                width: '100%', 
                maxWidth: '520px', 
                padding: '40px', 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                gap: '24px',
                textAlign: 'center'
              }}
            >
              <Users size={48} className="glow-blue" style={{ color: 'var(--accent-blue)' }} />
              <div>
                <h3 style={{ fontSize: '1.5rem', marginBottom: '8px' }}>Lobby Room</h3>
                <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem' }}>
                  Share room code <strong>{roomCode}</strong> with your friends to join!
                </p>
              </div>

              <div 
                className="glass-panel-light" 
                style={{ 
                  width: '100%', 
                  padding: '16px', 
                  fontSize: '0.85rem', 
                  color: 'rgba(255,255,255,0.5)',
                  textAlign: 'left'
                }}
              >
                <p style={{ marginBottom: '8px', color: '#fff', fontWeight: '600' }}>Game Setup:</p>
                <ul style={{ paddingLeft: '16px' }}>
                  <li>Minimum players: 2</li>
                  <li>Rounds: 3 rounds per player</li>
                  <li>Time limit: 60s per word</li>
                </ul>
              </div>

              {isHost ? (
                <button
                  onClick={handleStartGame}
                  className="btn-primary"
                  style={{
                    width: '100%',
                    padding: '14px',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px'
                  }}
                  disabled={players.length < 2}
                >
                  <Play size={18} />
                  Start Skribbl Match
                </button>
              ) : (
                <div style={{ color: 'var(--warning-color)', fontSize: '0.9rem', fontStyle: 'italic' }}>
                  Waiting for host to start the game...
                </div>
              )}
            </div>
          ) : (
            // ACTIVE CANVAS VIEW
            <GameCanvas 
              socket={socketRef.current} 
              isDrawer={isDrawer} 
              drawerUsername={drawer} 
            />
          )}
        </div>

        {/* Right Side: Chatbox */}
        <div style={{ height: '100%', overflow: 'hidden' }}>
          <ChatBox 
            messages={messages} 
            onSendMessage={handleSendMessage} 
            isDrawer={isDrawer} 
          />
        </div>

      </div>
    </div>
  );
}
