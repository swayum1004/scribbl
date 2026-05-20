import React, { useRef, useEffect, useState } from 'react';
import { Video, VideoOff, Trash2, Eraser, Edit3, Loader2 } from 'lucide-react';

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 500;
const BUTTON_RADIUS = 36;

const BUTTONS = [
  { name: 'draw', x: 400, y: 130, label: 'Draw Mode ✏️', color: 'rgba(168, 85, 247, 0.85)' },
  { name: 'erase', x: 530, y: 250, label: 'Eraser Mode 🧽', color: 'rgba(239, 68, 68, 0.85)' },
  { name: 'clear', x: 400, y: 370, label: 'Clear Canvas 🗑️', color: 'rgba(245, 158, 11, 0.85)' },
  { name: 'close', x: 270, y: 250, label: 'Close Menu ❌', color: 'rgba(107, 114, 128, 0.85)' }
];

export default function GameCanvas({ socket, isDrawer, drawerUsername }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null); // Drawing canvas
  const uiCanvasRef = useRef(null); // Cursor/UI overlay canvas
  
  const [useWebcam, setUseWebcam] = useState(true);
  const [color, setColor] = useState('#a855f7');
  const [brushSize, setBrushSize] = useState(6);
  const [tool, setTool] = useState('pen'); // 'pen' or 'eraser'
  
  const [trackerLoaded, setTrackerLoaded] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [gesture, setGesture] = useState('NO_HAND');
  
  const [isMouseDrawing, setIsMouseDrawing] = useState(false);
  const [menuActive, setMenuActive] = useState(false);
  
  // Tracking references (to avoid React re-renders on fast animation loops)
  const handPrevPointRef = useRef(null);
  const mousePrevPointRef = useRef(null);
  const smoothedPointRef = useRef(null);
  const activeColorRef = useRef(color);
  const activeBrushSizeRef = useRef(brushSize);
  const activeToolRef = useRef(tool);
  const activeSocketRef = useRef(socket);
  const activeIsDrawerRef = useRef(isDrawer);
  const useWebcamRef = useRef(useWebcam);

  // Circular Menu States (referenced inside fast MediaPipe loops)
  const menuActiveRef = useRef(false);
  const hoveredButtonRef = useRef(null);
  const hoverStartTimeRef = useRef(null);
  const lastMenuToggleTimeRef = useRef(0);

  // Sync references to avoid closures reading old state
  useEffect(() => { activeColorRef.current = color; }, [color]);
  useEffect(() => { activeBrushSizeRef.current = brushSize; }, [brushSize]);
  useEffect(() => { activeToolRef.current = tool; }, [tool]);
  useEffect(() => { activeSocketRef.current = socket; }, [socket]);
  useEffect(() => { activeIsDrawerRef.current = isDrawer; }, [isDrawer]);
  useEffect(() => { useWebcamRef.current = useWebcam; }, [useWebcam]);
  useEffect(() => { menuActiveRef.current = menuActive; }, [menuActive]);

  // Handle drawing coordinates sent from other players
  useEffect(() => {
    if (!socket) return;

    const handleMessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'draw') {
        const { x1, y1, x2, y2, color: drawColor, thickness, isEraser } = message.data;
        drawRemoteStroke(x1, y1, x2, y2, drawColor, thickness, isEraser);
      } else if (message.type === 'clear') {
        clearLocalCanvas();
      }
    };

    socket.addEventListener('message', handleMessage);
    return () => socket.removeEventListener('message', handleMessage);
  }, [socket]);

  // Clear drawing canvas locally
  const clearLocalCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  // Broadcast a canvas clear
  const triggerClear = () => {
    clearLocalCanvas();
    if (activeSocketRef.current && activeSocketRef.current.readyState === WebSocket.OPEN) {
      activeSocketRef.current.send(JSON.stringify({ type: 'clear' }));
    }
  };

  // Remote drawing drawing helper
  const drawRemoteStroke = (x1, y1, x2, y2, drawColor, thickness, isEraser) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = isEraser ? '#0b0b0f' : drawColor; // Match page background if eraser
    ctx.lineWidth = thickness;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
    }
    
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over'; // Reset
  };

  // Local drawing helper
  const drawLocalStroke = (x1, y1, x2, y2) => {
    const isEraser = activeToolRef.current === 'eraser';
    const drawColor = activeColorRef.current;
    const thickness = isEraser ? activeBrushSizeRef.current * 4 : activeBrushSizeRef.current;
    
    // Draw locally
    drawRemoteStroke(x1, y1, x2, y2, drawColor, thickness, isEraser);
    
    // Send to other players
    if (activeSocketRef.current && activeSocketRef.current.readyState === WebSocket.OPEN) {
      activeSocketRef.current.send(JSON.stringify({
        type: 'draw',
        data: { x1, y1, x2, y2, color: drawColor, thickness, isEraser }
      }));
    }
  };

  // MOUSE FALLBACK DRAWING METHODS
  const handleMouseDown = (e) => {
    if (!activeIsDrawerRef.current || menuActiveRef.current) return;
    setIsMouseDrawing(true);
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    mousePrevPointRef.current = { x, y };
  };

  const handleMouseMove = (e) => {
    if (!isMouseDrawing || !activeIsDrawerRef.current || !mousePrevPointRef.current || menuActiveRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    
    drawLocalStroke(mousePrevPointRef.current.x, mousePrevPointRef.current.y, x, y);
    mousePrevPointRef.current = { x, y };
  };

  const handleMouseUp = () => {
    setIsMouseDrawing(false);
    mousePrevPointRef.current = null;
  };

  // Helper to draw icons inside circular menu buttons
  const drawButtonIcon = (ctx, name, x, y) => {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    
    if (name === 'draw') {
      ctx.beginPath();
      ctx.moveTo(x - 10, y + 10);
      ctx.lineTo(x + 10, y - 10);
      ctx.stroke();
    } else if (name === 'erase') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.rect(x - 12, y - 8, 24, 16);
      ctx.fill();
    } else if (name === 'clear') {
      ctx.beginPath();
      ctx.moveTo(x - 10, y - 8);
      ctx.lineTo(x + 10, y - 8);
      ctx.moveTo(x - 8, y - 8);
      ctx.lineTo(x - 6, y + 10);
      ctx.lineTo(x + 6, y + 10);
      ctx.lineTo(x + 8, y - 8);
      ctx.stroke();
    } else if (name === 'close') {
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 9);
      ctx.lineTo(x + 9, y + 9);
      ctx.moveTo(x + 9, y - 9);
      ctx.lineTo(x - 9, y + 9);
      ctx.stroke();
    }
  };

  // MEDIAPIPE GESTURE CONTROL LOGIC
  useEffect(() => {
    let activeCamera = null;
    let activeHands = null;
    let isComponentMounted = true;

    const checkMediaPipe = setInterval(() => {
      if (window.Hands && window.Camera) {
        clearInterval(checkMediaPipe);
        if (isComponentMounted) initializeMediaPipe();
      }
    }, 200);

    const initializeMediaPipe = () => {
      setTrackerLoaded(true);

      const onResults = (results) => {
        if (!isComponentMounted) return;
        
        const uiCanvas = uiCanvasRef.current;
        if (!uiCanvas) return;
        const uiCtx = uiCanvas.getContext('2d');
        
        // Clear UI/Cursor layer
        uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);
        
        // If camera display is off, ignore hand gestures entirely
        if (!useWebcamRef.current) {
          setGesture('NO_HAND');
          handPrevPointRef.current = null;
          smoothedPointRef.current = null;
          return;
        }
        
        // No hands detected
        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
          setGesture('NO_HAND');
          handPrevPointRef.current = null;
          smoothedPointRef.current = null;
          hoveredButtonRef.current = null;
          hoverStartTimeRef.current = null;
          return;
        }

        const landmarks = results.multiHandLandmarks[0];
        const now = Date.now();
        
        // 1. GESTURE DETECTION
        const isIndexUp = landmarks[8].y < landmarks[6].y;
        const isMiddleUp = landmarks[12].y < landmarks[10].y;
        const isRingUp = landmarks[16].y < landmarks[14].y;
        const isPinkyUp = landmarks[20].y < landmarks[18].y;

        let currentGesture = 'HOVER';
        
        if (isIndexUp && isMiddleUp && isRingUp && isPinkyUp) {
          currentGesture = 'OPEN_PALM';
        } else if (isIndexUp && isMiddleUp && !isRingUp && !isPinkyUp) {
          currentGesture = 'ERASE';
        } else if (isIndexUp && !isMiddleUp && !isRingUp && !isPinkyUp) {
          currentGesture = 'DRAW';
        } else if (!isIndexUp && !isMiddleUp && !isRingUp && !isPinkyUp) {
          currentGesture = 'FIST';
        }
        
        setGesture(currentGesture);

        // 2. COORDINATE TRANSLATION & EMA SMOOTHING
        const rawX = landmarks[8].x;
        const rawY = landmarks[8].y;
        const targetX = (1 - rawX) * CANVAS_WIDTH;
        const targetY = rawY * CANVAS_HEIGHT;

        let currentX = targetX;
        let currentY = targetY;

        if (smoothedPointRef.current) {
          const alpha = 0.35; // Smoothing factor (lower = smoother, higher = sharper)
          currentX = alpha * targetX + (1 - alpha) * smoothedPointRef.current.x;
          currentY = alpha * targetY + (1 - alpha) * smoothedPointRef.current.y;
        }
        smoothedPointRef.current = { x: currentX, y: currentY };

        // 3. OPEN_PALM GESTURE MENU OPEN (Only opens, does not close. Closes on selection)
        if (activeIsDrawerRef.current && currentGesture === 'OPEN_PALM' && now - lastMenuToggleTimeRef.current > 1500) {
          if (!menuActiveRef.current) {
            setMenuActive(true);
            menuActiveRef.current = true;
            lastMenuToggleTimeRef.current = now;
            
            hoveredButtonRef.current = null;
            hoverStartTimeRef.current = null;
            handPrevPointRef.current = null;
          }
        }

        // 4. RENDER & PROCESS INTERACTION
        if (activeIsDrawerRef.current) {
          if (menuActiveRef.current) {
            // ==========================================
            // CIRCULAR MENU LOGIC & RENDER
            // ==========================================
            
            // Check overlaps with buttons
            let activeHover = null;
            for (const btn of BUTTONS) {
              const dx = currentX - btn.x;
              const dy = currentY - btn.y;
              if (Math.sqrt(dx * dx + dy * dy) < BUTTON_RADIUS) {
                activeHover = btn.name;
                break;
              }
            }

            // Hover timers
            if (activeHover) {
              if (hoveredButtonRef.current !== activeHover) {
                hoveredButtonRef.current = activeHover;
                hoverStartTimeRef.current = now;
              } else {
                const elapsed = now - hoverStartTimeRef.current;
                const progress = Math.min(elapsed / 2000, 1); // 2.0 seconds timer
                
                if (progress >= 1) {
                  // Trigger Action
                  if (activeHover === 'draw') {
                    setTool('pen');
                    setColor('#a855f7');
                  } else if (activeHover === 'erase') {
                    setTool('eraser');
                  } else if (activeHover === 'clear') {
                    triggerClear();
                  }
                  
                  // Dismiss menu
                  setMenuActive(false);
                  menuActiveRef.current = false;
                  hoveredButtonRef.current = null;
                  hoverStartTimeRef.current = null;
                }
              }
            } else {
              hoveredButtonRef.current = null;
              hoverStartTimeRef.current = null;
            }

            // --- DRAW VISUAL MENU OVERLAYS ---
            // Transparent dark backdrop
            uiCtx.fillStyle = 'rgba(7, 7, 10, 0.65)';
            uiCtx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            
            // Connection Ring
            uiCtx.beginPath();
            uiCtx.arc(400, 250, 120, 0, 2 * Math.PI);
            uiCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            uiCtx.lineWidth = 4;
            uiCtx.stroke();

            // Center Node
            uiCtx.beginPath();
            uiCtx.arc(400, 250, 24, 0, 2 * Math.PI);
            uiCtx.fillStyle = '#12121d';
            uiCtx.fill();
            uiCtx.strokeStyle = 'var(--accent-purple)';
            uiCtx.lineWidth = 3;
            uiCtx.stroke();

            // Center label
            uiCtx.fillStyle = '#ffffff';
            uiCtx.font = "bold 11px 'Outfit', sans-serif";
            uiCtx.textAlign = 'center';
            uiCtx.fillText("MENU", 400, 254);

            // Draw Buttons
            BUTTONS.forEach(btn => {
              const isHovered = hoveredButtonRef.current === btn.name;
              const progress = isHovered ? Math.min((Date.now() - hoverStartTimeRef.current) / 2000, 1) : 0;
              const scale = isHovered ? 4 : 0;

              // Draw connection line
              uiCtx.beginPath();
              uiCtx.moveTo(400, 250);
              uiCtx.lineTo(btn.x, btn.y);
              uiCtx.strokeStyle = isHovered ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.1)';
              uiCtx.lineWidth = isHovered ? 3 : 2;
              uiCtx.stroke();

              // Circle Button base
              uiCtx.beginPath();
              uiCtx.arc(btn.x, btn.y, BUTTON_RADIUS + scale, 0, 2 * Math.PI);
              uiCtx.fillStyle = btn.color;
              uiCtx.fill();
              uiCtx.strokeStyle = isHovered ? '#ffffff' : 'rgba(255,255,255,0.2)';
              uiCtx.lineWidth = isHovered ? 2.5 : 1.5;
              uiCtx.stroke();

              // Hover progress ring
              if (isHovered) {
                uiCtx.beginPath();
                uiCtx.arc(btn.x, btn.y, BUTTON_RADIUS + 8, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * progress);
                uiCtx.strokeStyle = 'white';
                uiCtx.lineWidth = 3.5;
                uiCtx.stroke();
              }

              // Text Label
              uiCtx.fillStyle = '#ffffff';
              uiCtx.font = "bold 13px 'Inter', sans-serif";
              uiCtx.textAlign = 'center';
              uiCtx.fillText(btn.label, btn.x, btn.y + BUTTON_RADIUS + 20);

              // Icon
              drawButtonIcon(uiCtx, btn.name, btn.x, btn.y);
            });

            // Navigation cursor (glowing point)
            uiCtx.beginPath();
            uiCtx.arc(currentX, currentY, 8, 0, 2 * Math.PI);
            uiCtx.fillStyle = '#ffffff';
            uiCtx.strokeStyle = 'var(--accent-blue)';
            uiCtx.lineWidth = 2.5;
            uiCtx.fill();
            uiCtx.stroke();

          } else {
            // ==========================================
            // STANDARD DRAWING ENGINE VISUALS
            // ==========================================
            uiCtx.beginPath();
            if (currentGesture === 'DRAW') {
              if (activeToolRef.current === 'eraser') {
                const eraseSize = activeBrushSizeRef.current * 4;
                uiCtx.rect(currentX - eraseSize/2, currentY - eraseSize/2, eraseSize, eraseSize);
                uiCtx.strokeStyle = '#ef4444';
                uiCtx.lineWidth = 2;
                uiCtx.stroke();
              } else {
                uiCtx.arc(currentX, currentY, activeBrushSizeRef.current / 2 + 2, 0, 2 * Math.PI);
                uiCtx.fillStyle = activeColorRef.current;
                uiCtx.strokeStyle = '#ffffff';
                uiCtx.lineWidth = 1.5;
                uiCtx.fill();
                uiCtx.stroke();
              }
            } else {
              // Hover marker
              uiCtx.arc(currentX, currentY, 6, 0, 2 * Math.PI);
              uiCtx.fillStyle = 'rgba(255, 255, 255, 0.8)';
              uiCtx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
              uiCtx.lineWidth = 1;
              uiCtx.fill();
              uiCtx.stroke();
            }

            // Text Banner Overlay
            uiCtx.fillStyle = 'rgba(0, 0, 0, 0.65)';
            uiCtx.fillRect(10, 10, 210, 36);
            uiCtx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
            uiCtx.strokeRect(10, 10, 210, 36);
            
            uiCtx.fillStyle = '#ffffff';
            uiCtx.font = "bold 13px 'Inter', sans-serif";
            uiCtx.textAlign = 'left';
            let statusText = "🖐️ Open Palm: Toggle Circular Menu";
            if (currentGesture === 'DRAW') {
              statusText = activeToolRef.current === 'eraser' ? "🧽 Erasing (Index)" : "✏️ Drawing (Index)";
            }
            
            uiCtx.fillText(statusText, 20, 32);

            // Execute draw stroke relays
            if (currentGesture === 'DRAW') {
              if (handPrevPointRef.current) {
                drawLocalStroke(handPrevPointRef.current.x, handPrevPointRef.current.y, currentX, currentY);
              }
              handPrevPointRef.current = { x: currentX, y: currentY };
            } else {
              handPrevPointRef.current = null;
            }
          }
        }
      };

      activeHands = new window.Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
      });

      activeHands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.65,
        minTrackingConfidence: 0.65
      });

      activeHands.onResults(onResults);

      if (videoRef.current) {
        activeCamera = new window.Camera(videoRef.current, {
          onFrame: async () => {
            if (videoRef.current) {
              await activeHands.send({ image: videoRef.current });
            }
          },
          width: 640,
          height: 480
        });

        activeCamera.start()
          .then(() => {
            if (isComponentMounted) setCameraActive(true);
          })
          .catch((err) => {
            console.error("Camera start failed:", err);
          });
      }
    };

    return () => {
      isComponentMounted = false;
      clearInterval(checkMediaPipe);
      if (activeCamera) activeCamera.stop();
      if (activeHands) activeHands.close();
    };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* Canvas viewport container */}
      <div 
        className="glass-panel" 
        style={{ 
          position: 'relative', 
          width: `${CANVAS_WIDTH}px`, 
          height: `${CANVAS_HEIGHT}px`, 
          overflow: 'hidden',
          backgroundColor: '#0b0b0f',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center'
        }}
      >
        {/* Webcam Video overlay element (mirrored horizontally) */}
        <video
          ref={videoRef}
          style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)', // Horizontal Mirror
            opacity: 0.45,
            zIndex: 1,
            pointerEvents: 'none',
            display: useWebcam ? 'block' : 'none'
          }}
          playsInline
          muted
        />

        {/* Drawing canvas layer (synced coordinates) */}
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            zIndex: 2,
            cursor: isDrawer ? 'crosshair' : 'not-allowed',
            background: 'transparent'
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />

        {/* Real-time UI and Pointer overlay canvas (Drawer only) */}
        <canvas
          ref={uiCanvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            zIndex: 3,
            pointerEvents: 'none',
            background: 'transparent'
          }}
        />

        {/* Loading overlay for hand gesture tracker */}
        {!trackerLoaded && (
          <div 
            style={{ 
              position: 'absolute', 
              zIndex: 10, 
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center', 
              gap: '12px',
              color: 'rgba(255,255,255,0.8)'
            }}
          >
            <Loader2 size={36} className="animate-spin" style={{ color: 'var(--accent-purple)' }} />
            <p style={{ fontFamily: 'Outfit', fontWeight: '500' }}>Initializing Hand Tracker...</p>
          </div>
        )}

        {/* Spectator notice */}
        {!isDrawer && (
          <div 
            style={{ 
              position: 'absolute', 
              top: '16px', 
              right: '16px', 
              zIndex: 5,
              background: 'rgba(0, 0, 0, 0.65)',
              padding: '6px 12px',
              borderRadius: '20px',
              fontSize: '0.8rem',
              border: '1px solid rgba(255,255,255,0.08)',
              pointerEvents: 'none'
            }}
          >
            👀 Spectating {drawerUsername} drawing
          </div>
        )}
      </div>

      {/* Control panel buttons for drawer */}
      <div 
        className="glass-panel-light" 
        style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          padding: '12px 20px',
          background: 'rgba(18, 18, 29, 0.4)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* Webcam Toggle */}
          <button
            onClick={() => setUseWebcam(!useWebcam)}
            className="btn-secondary"
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.85rem'
            }}
            title="Toggle Webcam Background"
          >
            {useWebcam ? <Video size={16} /> : <VideoOff size={16} />}
            <span>Webcam {useWebcam ? 'ON' : 'OFF'}</span>
          </button>

          {/* Color Palettes (Drawer only) */}
          {isDrawer && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderLeft: '1px solid rgba(255,255,255,0.1)', paddingLeft: '16px' }}>
              {['#a855f7', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ffffff'].map((c) => (
                <button
                  key={c}
                  onClick={() => { setColor(c); setTool('pen'); }}
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: color === c && tool === 'pen' ? '2px solid white' : '1px solid rgba(0,0,0,0.5)',
                    cursor: 'pointer',
                    transform: color === c && tool === 'pen' ? 'scale(1.15)' : 'scale(1)',
                    transition: 'all 0.15s ease'
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {isDrawer && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Tool Selection (Pen vs Eraser) */}
            <div style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', borderRadius: '8px', padding: '2px', border: '1px solid var(--border-glass)' }}>
              <button
                onClick={() => setTool('pen')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  background: tool === 'pen' ? 'rgba(255,255,255,0.08)' : 'transparent',
                  color: tool === 'pen' ? 'var(--accent-purple)' : '#9ca3af',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.85rem'
                }}
              >
                <Edit3 size={14} />
                Draw
              </button>
              <button
                onClick={() => setTool('eraser')}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: 'none',
                  background: tool === 'eraser' ? 'rgba(255,255,255,0.08)' : 'transparent',
                  color: tool === 'eraser' ? '#ef4444' : '#9ca3af',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.85rem'
                }}
              >
                <Eraser size={14} />
                Eraser
              </button>
            </div>

            {/* Brush Size Slider */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: 'rgba(255,255,255,0.6)' }}>
              <span>Size:</span>
              <input
                type="range"
                min="2"
                max="24"
                value={brushSize}
                onChange={(e) => setBrushSize(parseInt(e.target.value))}
                style={{ cursor: 'pointer', width: '80px', accentColor: 'var(--accent-purple)' }}
              />
              <span style={{ minWidth: '18px', textAlign: 'right' }}>{brushSize}px</span>
            </div>

            {/* Clear Canvas */}
            <button
              onClick={triggerClear}
              className="btn-secondary"
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.85rem',
                color: '#ef4444',
                borderColor: 'rgba(239, 68, 68, 0.2)'
              }}
              title="Clear Canvas"
            >
              <Trash2 size={15} />
              Clear
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
