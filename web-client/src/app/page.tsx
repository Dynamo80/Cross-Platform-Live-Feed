'use client';

import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';

interface LiveMessage {
  id: number;
  createdAt: number;
  content: string;
  isDeleted: boolean; 
}

const WS_URL = 'ws://localhost:8000/ws/feed';

const FlickeringChar = ({ char, tick }: { char: string; tick: number }) => {
  const opacity = useMemo(() => {
    if (char !== '░') return 1.0;
    return 0.2 + Math.random() * 0.8;
  }, [char, tick]);

  if (char === '░') {
    return <span style={{ opacity, color: '#ff4444' }}>{char}</span>;
  }
  return <span>{char}</span>;
};

const MessageItem = ({ 
  message, 
  tick, 
  onExited 
}: { 
  message: LiveMessage; 
  tick: number;
  onExited: (id: number) => void;
}) => {
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    if (message.isDeleted && !removed) {
      setRemoved(true);  
    }
  }, [message.isDeleted, removed]);

  const chars = Array.from(message.content);

  return (
    <div
      style={{
        maxHeight: removed ? 0 : '200px',
        opacity: removed ? 0 : 1,
        overflow: 'hidden',
        transition: 'max-height 500ms ease, opacity 500ms ease, padding 500ms ease, margin 500ms ease',
        padding: removed ? 0 : '16px',
        marginBottom: removed ? 0 : '16px',
        border: '1px solid #333',
        borderRadius: '8px',
        backgroundColor: '#1f1f1f',
        color: '#fff'
      }}
      onTransitionEnd={(e) => {
        if (removed && e.propertyName === 'max-height') {
          onExited(message.id);
        }
      }}
    >
      <div suppressHydrationWarning style={{ fontSize: '0.8rem', color: '#888', marginBottom: '8px' }}>
        #{message.id}: {new Date(message.createdAt * 1000).toLocaleTimeString()}
      </div>
      <div style={{ fontFamily: 'monospace', fontSize: '1.2rem', color: '#fff' }}>
        {chars.map((c, i) => (
          <FlickeringChar key={`${message.id}-${i}`} char={c} tick={tick} />
        ))}
      </div>
    </div>
  );
};

export default function FeedPage() {
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [entropy, setEntropy] = useState<number>(0);
  const [tick, setTick] = useState<number>(0);  
  
  const messagesRef = useRef<LiveMessage[]>([]);
  
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    let ws: WebSocket;
    let connectTimeout: any;

    const connect = () => {
      ws = new WebSocket(WS_URL);
      ws.binaryType = 'arraybuffer';

      let tempReceivedIds: Set<number> = new Set();
      let refreshTimeout: any;

      ws.onmessage = (event) => {
        const data = event.data as ArrayBuffer;
        
        if (data.byteLength === 4) {
          const view = new DataView(data);
          const ent = view.getFloat32(0);
          setEntropy(ent);
          
          setTick(Date.now());
          
          const currentReceivedIds = new Set(tempReceivedIds);
          
          setMessages(prev => prev.map(m => {
            if (!currentReceivedIds.has(m.id) && !m.isDeleted) {
              return { ...m, isDeleted: true };
            }
            return m;
          }));
          
          tempReceivedIds.clear();
          return;
        }

        try {
          const view       = new DataView(event.data);
          const id         = view.getUint32(0);
          const createdAt  = view.getFloat32(4);
          const contentLen = view.getUint16(8);
          
          if (data.byteLength < 10 + contentLen + 1) return;

          const contentBytes = new Uint8Array(event.data, 10, contentLen);
          const content    = new TextDecoder().decode(contentBytes);
          const checksum   = new Uint8Array(event.data)[10 + contentLen];

          let expectedChk = 0;
          for (let i = 0; i < contentBytes.length; i++) {
            expectedChk ^= contentBytes[i];
          }

          if (checksum !== expectedChk) {
            return;
          }

          tempReceivedIds.add(id);

          setMessages(prev => {
            const idx = prev.findIndex(m => m.id === id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = { ...next[idx], content };
              return next;
            }
            return [{ id, createdAt, content, isDeleted: false }, ...prev];
          });
          
        } catch (e) {
        }
      };

      ws.onclose = () => {
        connectTimeout = setTimeout(connect, 3000);
      };
    };

    connect();

    return () => {
      clearTimeout(connectTimeout);
      if (ws) ws.close();
    };
  }, []);

  const handleExited = useCallback((id: number) => {
    setMessages(prev => prev.filter(m => m.id !== id));
  }, []);

  return (
    <main style={{ maxWidth: '600px', margin: '0 auto', padding: '40px 20px', fontFamily: 'sans-serif', backgroundColor: '#0a0a0a'}}>
      <header style={{ marginBottom: '40px', borderBottom: '1px solid #333', paddingBottom: '20px' }}>
        <h1 style={{ fontSize: '2rem', margin: '0 0 8px 0', color: '#fff' }}>Live Feed</h1>
        <div style={{ color: '#888', display: 'flex', justifyContent: 'space-between' }}>
          <span>Global Entropy</span>
          <span style={{ color: '#ff4444', fontWeight: 'bold' }}>{(entropy * 100).toFixed(1)}%</span>
        </div>
      </header>
      
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {messages.map(m => (
          <MessageItem 
            key={m.id} 
            message={m} 
            tick={tick} 
            onExited={handleExited} 
          />
        ))}
      </div>
    </main>
  );
}
