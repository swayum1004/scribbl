import React from 'react';
import { Crown, PenTool, CheckCircle2, User } from 'lucide-react';

export default function PlayerList({ players, drawerUsername }) {
  return (
    <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '20px' }}>
      <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <User size={20} className="glow-blue" />
        Players ({players.length})
      </h2>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflowY: 'auto', flexGrow: 1 }}>
        {players.map((player) => {
          const isDrawer = player.username === drawerUsername;
          const isCorrect = player.guessed_correctly;
          
          return (
            <div
              key={player.username}
              className={`glass-panel-light ${isDrawer ? 'pulsing-drawer' : ''} ${isCorrect ? 'glow-border-success' : ''}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                transition: 'all 0.3s ease',
                position: 'relative',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div 
                  style={{ 
                    width: '32px', 
                    height: '32px', 
                    borderRadius: '50%', 
                    background: isDrawer ? 'var(--accent-gradient)' : 'rgba(255, 255, 255, 0.05)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid var(--border-glass)'
                  }}
                >
                  {isDrawer ? <PenTool size={16} color="white" /> : <User size={16} />}
                </div>
                <div>
                  <div style={{ fontWeight: '600', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {player.username}
                    {player.is_host && <Crown size={14} style={{ color: 'var(--warning-color)' }} title="Host" />}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'rgba(255, 255, 255, 0.5)' }}>
                    {player.score} pts
                  </div>
                </div>
              </div>

              {isCorrect && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--success-color)' }}>
                  <CheckCircle2 size={18} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
