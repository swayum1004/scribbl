import React, { useState, useRef, useEffect } from 'react';
import { Send, MessageSquare } from 'lucide-react';

export default function ChatBox({ messages, onSendMessage, isDrawer }) {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef(null);

  const handleSend = (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '20px' }}>
      <h2 style={{ fontSize: '1.25rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <MessageSquare size={20} className="glow-blue" />
        Live Chat / Guesses
      </h2>

      {/* Chat History */}
      <div 
        style={{ 
          flexGrow: 1, 
          overflowY: 'auto', 
          marginBottom: '16px', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '8px',
          paddingRight: '4px'
        }}
      >
        {messages.map((msg, idx) => {
          if (msg.isSystem) {
            const isCorrect = msg.correct;
            return (
              <div 
                key={idx} 
                style={{ 
                  background: isCorrect ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 255, 255, 0.03)',
                  border: isCorrect ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(255, 255, 255, 0.05)',
                  color: isCorrect ? 'var(--success-color)' : 'rgba(255, 255, 255, 0.6)',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  textAlign: 'center',
                  fontWeight: isCorrect ? '600' : '400',
                  animation: 'slideUp 0.3s ease forwards'
                }}
              >
                {msg.text}
              </div>
            );
          }

          return (
            <div 
              key={idx} 
              style={{ 
                padding: '6px 10px',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.01)',
                fontSize: '0.9rem',
                wordBreak: 'break-all',
                animation: 'slideUp 0.3s ease forwards'
              }}
            >
              <span style={{ fontWeight: '700', color: 'var(--accent-purple)', marginRight: '6px' }}>
                {msg.sender}:
              </span>
              <span>{msg.text}</span>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Box */}
      <form onSubmit={handleSend} style={{ display: 'flex', gap: '8px' }}>
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isDrawer}
          placeholder={isDrawer ? "You are drawing! Don't guess!" : "Type your guess here..."}
          style={{
            flexGrow: 1,
            background: 'rgba(0, 0, 0, 0.2)',
            border: '1px solid var(--border-glass)',
            borderRadius: '10px',
            padding: '12px 16px',
            color: 'white',
            outline: 'none',
            fontSize: '0.95rem',
            transition: 'all 0.2s ease',
          }}
          onFocus={(e) => e.target.style.borderColor = 'var(--accent-blue)'}
          onBlur={(e) => e.target.style.borderColor = 'var(--border-glass)'}
        />
        <button
          type="submit"
          disabled={isDrawer || !inputText.trim()}
          className="btn-primary"
          style={{
            borderRadius: '10px',
            width: '46px',
            height: '46px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: isDrawer ? 0.5 : 1,
            cursor: isDrawer ? 'not-allowed' : 'pointer'
          }}
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
