import React, { useState, useRef, useEffect, forwardRef, useImperativeHandle, useCallback } from 'react';
import { renderMarkdownWithMath } from '../utils';
import html2canvas from 'html2canvas';
import '../style/help.css';

const VIRTUAL_WIDTH = 1920;

const Whiteboard = forwardRef(({ isExploreOpen, setExploreOpen, onResourceClick, setHelpOpen }, ref) => {
    const [items, setItems] = useState([{ type: 'canvas', id: 'init', data: null }]);
    const [color, setColor] = useState('#ffffff');
    const [isEraser, setIsEraser] = useState(false);
    const [scale, setScale] = useState(1);

    const containerRef = useRef();
    const viewportRef = useRef();
    const scaleRef = useRef(1);
    const whiteboardStateRef = useRef({
        drawing: false,
        activeCanvas: null,
        activeCtx: null,
        undoStack: [],
        lastMaxY: 0,
        allClears: new Set()
    });

    useImperativeHandle(ref, () => ({
        addVisualBlock: (type, data) => {
            // 2. Replace specific loading block if exists, or append after the frontier
            setItems(prev => {
                const newId = Date.now().toString();
                // Find a loading block that specifically matches this content type (e.g. video, text)
                const specificLoadingIdx = prev.findIndex(i => i.type === 'loading' && i.subType === type);

                if (specificLoadingIdx !== -1) {
                    const newItems = [...prev];
                    newItems[specificLoadingIdx] = { type, data, id: newId };
                    return newItems;
                }

                const lastCanvasIdx = prev.map(i => i.type).lastIndexOf('canvas');

                if (lastCanvasIdx !== -1) {
                    const nextItems = [...prev];
                    // Always insert AFTER the last canvas to preserve scribbles
                    // Convert last canvas to archive, insert visual, add new frontier
                    nextItems.splice(lastCanvasIdx + 1, 0,
                        { type, data, id: newId },
                        { type: 'canvas', id: newId + '_next', data: null }
                    );
                    return nextItems;
                }

                return [...prev, { type, data, id: newId }, { type: 'canvas', id: newId + '_next', data: null }];
            });
        },
        showLoading: (message, subType) => {
            setItems(prev => {
                const targetSubType = subType || 'thinking';

                // 1. Check for EXACT match (e.g. updating progress on "video")
                const exactIdx = prev.findIndex(i => i.type === 'loading' && i.subType === targetSubType);
                if (exactIdx !== -1) {
                    const newItems = [...prev];
                    newItems[exactIdx] = { ...newItems[exactIdx], message };
                    return newItems;
                }

                // 2. Check for GENERIC 'thinking' match to convert (first task triggers this)
                const genericIdx = prev.findIndex(i => i.type === 'loading' && (i.subType === 'thinking' || !i.subType));
                if (genericIdx !== -1) {
                    const newItems = [...prev];
                    newItems[genericIdx] = { ...newItems[genericIdx], message, subType: targetSubType };
                    return newItems;
                }

                // 3. Create NEW loading block (parallel task)
                const nextItems = [...prev];
                const lastCanvasIdx = nextItems.map(i => i.type).lastIndexOf('canvas');

                const loadingItem = { type: 'loading', id: 'loading_' + Date.now() + '_' + Math.random(), message, subType: targetSubType };
                const frontierCanvas = { type: 'canvas', id: 'canvas_' + Date.now() + '_' + Math.random(), data: null };

                if (lastCanvasIdx !== -1) {
                    nextItems.splice(lastCanvasIdx + 1, 0, loadingItem, frontierCanvas);
                } else {
                    nextItems.push(loadingItem, frontierCanvas);
                }
                return nextItems;
            });
        },
        hideLoading: (subType) => {
            // Only remove the loading block matching this subtype (e.g. if video fails, keep text loader)
            setItems(prev => prev.filter(i => !(i.type === 'loading' && i.subType === subType)));
        },
        loadData: (data) => {
            try {
                if (!data) {
                    setItems([{ type: 'canvas', id: 'init_' + Date.now(), data: null }]);
                    return;
                }
                const parsed = JSON.parse(data);
                if (Array.isArray(parsed)) {
                    whiteboardStateRef.current.drawing = false;
                    whiteboardStateRef.current.activeCanvas = null;

                    let newItems = parsed.map((item, idx) => ({ ...item, id: item.id || idx }));

                    // Ensure there is always a frontier canvas at the end
                    if (newItems.length > 0 && newItems[newItems.length - 1].type !== 'canvas') {
                        newItems.push({ type: 'canvas', id: 'frontier_' + Date.now(), data: null });
                    }
                    // Handle empty board case
                    if (newItems.length === 0) {
                        newItems = [{ type: 'canvas', id: 'init_' + Date.now(), data: null }];
                    }

                    setItems(newItems);
                }
            } catch (e) {
                console.error("Failed to load board data", e);
                setItems([{ type: 'canvas', id: 'init_' + Date.now(), data: null }]);
            }
        },
        getData: () => {
            try {
                const mainCanvases = Array.from(containerRef.current?.querySelectorAll(':scope > canvas') || []);
                let canvasIdx = 0;
                const serialized = items.map((item) => {
                    if (item.type === 'canvas') {
                        const canvas = mainCanvases[canvasIdx++];
                        if (canvas && canvas.width > 0 && canvas.height > 0) {
                            // Use PNG to preserve transparency
                            return { ...item, data: canvas.toDataURL('image/png') };
                        }
                        return { ...item, data: null };
                    }
                    return item;
                }).filter(item => item.type !== 'loading');
                return JSON.stringify(serialized);
            } catch (e) {
                console.error("Failed to serialize board data", e);
                return null;
            }
        },
        clearAll: () => {
            setItems([{ type: 'canvas', id: 'init_' + Date.now(), data: null }]);
        }
    }));

    const handleUndo = useCallback(() => {
        if (whiteboardStateRef.current.undoActive) {
            whiteboardStateRef.current.undoActive();
        }
    }, []);

    const handleClear = useCallback(() => {
        if (!window.confirm("Are you sure you want to clear the entire whiteboard? This cannot be undone.")) return;
        // Reset to initial state instead of just clearing canvases manually
        setItems([{ type: 'canvas', id: 'init_' + Date.now(), data: null }]);
        whiteboardStateRef.current.allClears = new Set();
        whiteboardStateRef.current.undoStack = [];
    }, []);

    useEffect(() => {
        if (items.length > 1) {
            const container = containerRef.current;
            if (container) {
                setTimeout(() => {
                    const blocks = container.querySelectorAll('.visual-block');
                    if (blocks.length > 0) {
                        const lastBlock = blocks[blocks.length - 1];
                        lastBlock.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    } else {
                        container.scrollTo({
                            top: container.scrollHeight,
                            behavior: 'smooth'
                        });
                    }
                }, 150); // Increased slightly to ensure render completion
            }
        }
    }, [items]);

    // Sync scale ref with state
    useEffect(() => {
        scaleRef.current = scale;
    }, [scale]);

    // Scale calculation effect
    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return;

        const calculateScale = () => {
            const availableWidth = viewport.clientWidth;
            const newScale = Math.min(1, availableWidth / VIRTUAL_WIDTH);
            setScale(newScale);
        };

        calculateScale();
        const resizeObserver = new ResizeObserver(calculateScale);
        resizeObserver.observe(viewport);
        return () => resizeObserver.disconnect();
    }, []);

    return (
        <div className="whiteboard-section animate-fade-in delay-1">
            <div className="whiteboard-controls">
                <button className="tool-btn" id="help-btn" onClick={() => setHelpOpen(true)} title="Help Guide" style={{ marginRight: '5px' }}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                        <line x1="12" y1="17" x2="12" y2="17"></line>
                    </svg>
                </button>
                <button className="tool-btn" id="resource-btn" title="Resources (Syllabus)" onClick={onResourceClick} style={{ marginRight: '5px' }}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
                    </svg>
                </button>
                <div className="divider"></div>
                <div className="color-picker" id="color-picker">
                    {['#ffffff', '#4285f4', '#ea4335', '#34a853', '#fbbc05'].map(c => (
                        <div
                            key={c}
                            className={`color-dot ${color === c && !isEraser ? 'active' : ''}`}
                            style={{ background: c }}
                            onClick={() => { setColor(c); setIsEraser(false); }}
                        />
                    ))}
                </div>

                <div className="divider"></div>

                <button className={`tool-btn ${isEraser ? 'active' : ''}`} id="eraser-btn" title="Eraser" onClick={() => setIsEraser(!isEraser)}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M15.14 3c-.51 0-1.02.2-1.41.59L2.59 14.73c-.78.78-.78 2.05 0 2.83L5.03 20c.78.78 2.05.78 2.83 0l11.14-11.14c.78-.79.78-2.05 0-2.83l-2.44-2.44c-.39-.39-.9-.59-1.42-.59zm.86 3.5l1.58 1.58-2.58 2.58-1.58-1.58 2.58-2.58zm-4 4l1.58 1.58-5.15 5.15H6.55L12 10.5z" />
                    </svg>
                </button>
                <button className="tool-btn" id="undo-btn" onClick={handleUndo} title="Undo">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z" />
                    </svg>
                </button>
                <button className="tool-btn red-variant" id="clear-btn" onClick={handleClear} title="Clear All">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                        <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                    </svg>
                </button>
            </div>

            <div className="whiteboard-viewport" ref={viewportRef} id="whiteboard-canvas-area">
                <div
                    className="whiteboard-scaler"
                    style={{
                        transform: `scale(${scale})`,
                        width: `${VIRTUAL_WIDTH}px`,
                        transformOrigin: 'top center'
                    }}
                >
                    <div className="whiteboard-main" ref={containerRef}>
                        {items.map((item, idx) => {
                            const prevItem = idx > 0 ? items[idx - 1] : null;
                            return item.type === 'canvas' ? (
                                <WhiteboardCanvas
                                    key={item.id}
                                    id={item.id}
                                    initialData={item.data}
                                    color={color}
                                    isEraser={isEraser}
                                    stateRef={whiteboardStateRef}
                                    scaleRef={scaleRef}
                                    isLast={idx === items.length - 1}
                                    isFirst={idx === 0}
                                    prevType={prevItem?.type}
                                    layoutTrigger={items.length}
                                />
                            ) : item.type === 'loading' ? (
                                <LoadingBlock key={item.id} message={item.message} type={item.subType} />
                            ) : (
                                <VisualBlock
                                    key={item.id}
                                    id={item.id}
                                    type={item.type}
                                    data={item.data}
                                    onDelete={() => setItems(prev => prev.filter(i => i.id !== item.id))}
                                    color={color}
                                    isEraser={isEraser}
                                    stateRef={whiteboardStateRef}
                                    scaleRef={scaleRef}
                                />
                            );
                        })}
                    </div>
                </div>
            </div>

            <ExploreOverlay isOpen={isExploreOpen} onClose={() => setExploreOpen(false)} />
        </div>
    );
});

function WhiteboardCanvas({ id, initialData, color, isEraser, stateRef, scaleRef, isOverlay, isLast, isFirst, prevType, layoutTrigger }) {
    const canvasRef = useRef();
    const localUndoStack = useRef([]);
    const MAX_UNDO = 20;

    const isEraserRef = useRef(isEraser);
    const colorRef = useRef(color);
    const isLastRef = useRef(isLast);
    const isFirstRef = useRef(isFirst);
    const prevTypeRef = useRef(prevType);
    const isResizingRef = useRef(false);
    const maxYRef = useRef(0);

    const adjustCanvasHeight = useCallback((canvas, minHeight, forceCompact = false, manualMaxY = null) => {
        if (!canvas) return;
        // Overlays are managed by ResizeObserver, do not auto-shrink based on content
        if (isOverlay) return;
        // Prevent re-entry or race conditions during resize
        if (isResizingRef.current) return;

        const dpr = window.devicePixelRatio || 1;
        const logicalHeight = canvas.height / dpr;
        const ctx = canvas.getContext('2d');

        // If forceCompact is true, treat as not last (archived state)
        const currentIsLast = forceCompact ? false : isLastRef.current;

        let minH = 0;
        if (isOverlay || !currentIsLast) {
            minH = 0;
        } else if (isFirstRef.current) {
            // First/Only canvas (Start of board) -> Extra Full Screen (1.5x) to ensure infinite feel
            minH = Math.max(window.innerHeight * 1.5, 1200);
        } else {
            // Frontier canvas (After content) -> Sufficient buffer (300px) to find space to draw
            minH = 300;
        }

        const calculatedMinHeight = minHeight !== undefined ? minHeight : minH;

        // Prevent IndexSizeError if canvas is 0-sized
        if (canvas.width === 0 || canvas.height === 0) return;

        let scannedMaxY = manualMaxY !== null ? manualMaxY : (maxYRef.current || 0);

        // If we don't have a manual value, perform a fresh pixel scan
        if (manualMaxY === null) {
            scannedMaxY = 0; // Reset for scan
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;
            let found = false;
            for (let y = canvas.height - 1; y >= 0; y--) {
                // Optimized column scan: sample every 4 columns for performance
                for (let x = 0; x < canvas.width; x += 4) {
                    if (data[(y * canvas.width + x) * 4 + 3] > 0) {
                        scannedMaxY = y / dpr;
                        found = true;
                        break;
                    }
                }
                if (found) break;
            }
        }

        // Update ref for future relative checks
        maxYRef.current = scannedMaxY;

        // Dynamic buffer & Height Calculation
        // ------------------------------------

        let desiredHeight = 0;

        if (isOverlay) {
            desiredHeight = logicalHeight;
        } else if (currentIsLast) {
            // FRONTIER:
            // Use 400px buffer if content exists, otherwise just the minH
            const buffer = 400;
            if (scannedMaxY > 0) {
                desiredHeight = Math.max(calculatedMinHeight, scannedMaxY + buffer);
            } else {
                desiredHeight = calculatedMinHeight;
            }
        } else {
            // ARCHIVED (Previous canvases):
            // Standard spacing buffer
            const buffer = 50;
            // Top Margin for the very first canvas if it's effectively empty (spacer)
            const topMargin = 150;

            if (scannedMaxY > 0) {
                // Has content: shrink to fit content + buffer
                desiredHeight = scannedMaxY + buffer;
            } else {
                // Empty:
                if (isFirstRef.current) {
                    // First canvas -> Use topMargin
                    desiredHeight = topMargin;
                } else {
                    // Other empty archived canvases collapse
                    desiredHeight = 0;
                }
            }
        }

        if (Math.abs(desiredHeight - logicalHeight) > 2) {
            isResizingRef.current = true;

            // Faster synchronous resize using temporary canvas
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = canvas.width;
            tempCanvas.height = canvas.height;
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.drawImage(canvas, 0, 0);

            canvas.height = desiredHeight * dpr;
            canvas.style.height = desiredHeight + 'px';

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // Restore DPi scale
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0); // Reset for logical copy
            ctx.globalCompositeOperation = 'copy';
            ctx.drawImage(tempCanvas, 0, 0);
            ctx.restore();

            isResizingRef.current = false;
        }
    }, [isOverlay]);

    useEffect(() => {
        isEraserRef.current = isEraser;
        colorRef.current = color;
        isLastRef.current = isLast;
        isFirstRef.current = isFirst;
        prevTypeRef.current = prevType;

        // Automatically adjust height when status changes (e.g. from isLast=true to false)
        if (canvasRef.current) {
            // CRITICAL: Do not interfere with resizing if the user is currently drawing on this canvas.
            // Layout changes (like adding a loading block) can trigger this effect, but we must wait until the user lifts their pen.
            if (stateRef.current.drawing && stateRef.current.activeCanvas === canvasRef.current) {
                return;
            }
            adjustCanvasHeight(canvasRef.current);
        }
    }, [isEraser, color, isLast, prevType, adjustCanvasHeight, layoutTrigger]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const container = canvas.parentElement;
        const dpr = window.devicePixelRatio || 1;

        const setSize = () => {
            const rect = container.getBoundingClientRect();
            // Use scrollWidth for overlays to ensure full coverage even if overflow exists
            const logicalWidth = isOverlay ? (container.parentElement?.scrollWidth || rect.width) : VIRTUAL_WIDTH;

            // HEIGHT CALCULATION:
            // - Overlays: Must match parent scrollHeight.
            // - Main Canvases: detailed 'adjustCanvasHeight' takes priority, but set a large default here to prevent flicker.
            let logicalHeight;
            if (isOverlay) {
                logicalHeight = container.parentElement?.scrollHeight || rect.height;
            } else {
                // For main canvases, preserve current height during resize to avoid resetting adjustCanvasHeight work
                // Fallback to Infinite Frontier logic if not set
                const currentH = canvas.height / dpr;
                if (currentH > 100) {
                    logicalHeight = currentH;
                } else {
                    logicalHeight = (isFirstRef.current || isLastRef.current) ? Math.max(window.innerHeight * 1.5, 1200) : 800;
                }
            }

            canvas.width = logicalWidth * dpr;
            canvas.height = logicalHeight * dpr;
            canvas.style.width = logicalWidth + 'px';
            canvas.style.height = logicalHeight + 'px';
            if (isOverlay) {
                canvas.style.pointerEvents = 'auto'; // Re-enable for the actual canvas
            }
            const ctx = canvas.getContext('2d');
            ctx.scale(dpr, dpr);
            // initialData is restored in the separate initialization useEffect below
        };
        setSize();

        let resizeObserver;
        if (isOverlay) {
            resizeObserver = new ResizeObserver(() => {
                const parent = container.parentElement;
                if (!parent) return;
                const rect = parent.getBoundingClientRect();
                const scrollHeight = parent.scrollHeight;
                const scrollWidth = parent.scrollWidth; // Capture full width
                const currentWidth = canvas.width / dpr;
                const currentHeight = canvas.height / dpr;

                // Check against scroll dimensions
                if (Math.abs(scrollWidth - currentWidth) > 1 || Math.abs(scrollHeight - currentHeight) > 1) {
                    const tempData = canvas.toDataURL();
                    canvas.width = scrollWidth * dpr;
                    canvas.height = scrollHeight * dpr;
                    canvas.style.width = scrollWidth + 'px';
                    canvas.style.height = scrollHeight + 'px';

                    const ctx = canvas.getContext('2d');
                    ctx.scale(dpr, dpr);

                    const img = new Image();
                    img.onload = () => {
                        ctx.save();
                        ctx.globalCompositeOperation = 'copy'; // Use copy to replace content cleanly
                        ctx.drawImage(img, 0, 0); // Preserve position, don't stretch
                        ctx.restore();
                    };
                    img.src = tempData;
                }
            });
            // Observe the parent (display area) because the container itself is absolute/100% and might lag
            resizeObserver.observe(container.parentElement || container);
        }

        setSize();

        // adjustCanvasHeight logic moved to useCallback above to be accessible by other effects

        const pushToUndo = () => {
            localUndoStack.current.push(canvas.toDataURL());
            if (localUndoStack.current.length > MAX_UNDO) localUndoStack.current.shift();
        };

        const restoreFromUndo = () => {
            if (localUndoStack.current.length === 0) return;
            const data = localUndoStack.current.pop();
            const img = new Image();
            img.onload = () => {
                const ctx = canvas.getContext('2d');
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.globalCompositeOperation = 'source-over';
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0);
                ctx.restore();
                maxYRef.current = 0; // Force scan on undo
                adjustCanvasHeight(canvas);
            };
            img.src = data;
        };

        const restoreFromData = (data) => {
            if (!data) return;
            const img = new Image();
            img.onload = () => {
                const ctx = canvas.getContext('2d');
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.globalCompositeOperation = 'source-over';
                ctx.drawImage(img, 0, 0);
                ctx.restore();
            };
            img.src = data;
        };

        stateRef.current.compactActive = () => adjustCanvasHeight(canvas, 0, true);

        const myClear = () => {
            pushToUndo();
            const ctx = canvas.getContext('2d');
            const dpr = window.devicePixelRatio || 1;
            ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
            maxYRef.current = 0; // Reset tracked max Y
            adjustCanvasHeight(canvas, 0);
        };

        if (!stateRef.current.allClears) stateRef.current.allClears = new Set();
        stateRef.current.allClears.add(myClear);

        const activateCanvas = () => {
            stateRef.current.undoActive = restoreFromUndo;
            stateRef.current.clearActive = myClear;
        };

        const startDrawing = (e) => {
            activateCanvas();
            pushToUndo();
            stateRef.current.drawing = true;
            stateRef.current.activeCanvas = canvas;
            stateRef.current.activeCtx = canvas.getContext('2d');
            draw(e);
        };

        const stopDrawing = () => {
            if (stateRef.current.drawing && stateRef.current.activeCanvas === canvas) {
                // When finishing a stroke, perform a height adjustment.
                // If we were erasing, we MUST do a full pixel scan to find the new true bottom.
                if (isEraserRef.current) {
                    adjustCanvasHeight(canvas);
                } else {
                    adjustCanvasHeight(canvas, undefined, false, maxYRef.current);
                }
            }
            stateRef.current.drawing = false;
            if (stateRef.current.activeCtx) stateRef.current.activeCtx.beginPath();
        };

        const draw = (e) => {
            if (!stateRef.current.drawing || stateRef.current.activeCanvas !== canvas) return;
            const rect = canvas.getBoundingClientRect();
            const currentScale = scaleRef?.current || 1;
            // Inverse-scale to convert screen coordinates to virtual coordinates
            const x = ((e.clientX || (e.touches && e.touches[0].clientX)) - rect.left) / currentScale;
            const y = ((e.clientY || (e.touches && e.touches[0].clientY)) - rect.top) / currentScale;

            const ctx = canvas.getContext('2d');
            const toolIsEraser = isEraserRef.current;
            ctx.lineWidth = toolIsEraser ? 40 : 5;
            ctx.lineCap = 'round';
            ctx.strokeStyle = toolIsEraser ? 'rgba(0,0,0,1)' : colorRef.current;
            ctx.globalCompositeOperation = toolIsEraser ? 'destination-out' : 'source-over';

            ctx.lineTo(x, y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x, y);

            // Update session max Y
            if (!isEraserRef.current && y > maxYRef.current) {
                maxYRef.current = y;
            }

            // PROACTIVE EXPANSION:
            // If the user is drawing near the bottom of the frontier canvas, expand it before they hit the edge.
            if (isLastRef.current && !isEraserRef.current) {
                const dpr = window.devicePixelRatio || 1;
                const logicalHeight = canvas.height / dpr;
                if (y > logicalHeight - 150) {
                    // Expand by 600px chunks to avoid frequent resizing
                    adjustCanvasHeight(canvas, logicalHeight + 600, false, y);
                }

                // AUTO-SCROLL NUDGE:
                // If drawing near the bottom of the viewport, scroll down automatically
                const viewport = canvas.closest('.whiteboard-viewport');
                if (viewport) {
                    const rect = viewport.getBoundingClientRect();
                    const clientY = e.clientY || (e.touches && e.touches[0].clientY);
                    if (clientY > rect.bottom - 60) {
                        viewport.scrollTop += 15;
                    }
                }
            }
        };

        canvas.addEventListener('mousedown', startDrawing);
        canvas.addEventListener('mousemove', draw);
        window.addEventListener('mouseup', stopDrawing);
        canvas.addEventListener('touchstart', (e) => { e.preventDefault(); startDrawing(e); }, { passive: false });
        canvas.addEventListener('touchmove', (e) => { e.preventDefault(); draw(e); }, { passive: false });
        canvas.addEventListener('touchend', stopDrawing);

        return () => {
            canvas.removeEventListener('mousedown', startDrawing);
            canvas.removeEventListener('mousemove', draw);
            window.removeEventListener('mouseup', stopDrawing);
            if (stateRef.current.allClears) {
                stateRef.current.allClears.delete(myClear);
            }
            if (resizeObserver) resizeObserver.disconnect();
        };
    }, [id, stateRef, isOverlay, adjustCanvasHeight]); // Added adjustCanvasHeight to dependencies

    // Separated initialization to handle persistent data without re-mounting effect
    useEffect(() => {
        if (initialData && canvasRef.current) {
            const canvas = canvasRef.current;
            const dpr = window.devicePixelRatio || 1;

            const img = new Image();
            img.onload = () => {
                // Size canvas to fit the saved image (which is at DPR resolution)
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                canvas.style.width = (img.naturalWidth / dpr) + 'px';
                canvas.style.height = (img.naturalHeight / dpr) + 'px';

                const ctx = canvas.getContext('2d');
                // Draw at raw pixel coordinates (saved data is already at DPR resolution)
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.globalCompositeOperation = 'copy';
                ctx.drawImage(img, 0, 0);
                ctx.restore();
                // Re-apply DPR scale for future drawing operations
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

                // Compact: trim empty space below content
                adjustCanvasHeight(canvas, 0);
            };
            img.src = initialData;
        }
    }, [id, initialData, isOverlay, adjustCanvasHeight]);

    return <canvas ref={canvasRef} className="whiteboard-canvas" style={{ pointerEvents: isOverlay ? 'auto' : undefined }} />;
}

function VisualBlock({ id, type, data, onDelete, color, isEraser, stateRef, scaleRef }) {
    const titles = {
        'video': '🎬 AI Animation',
        'graph': '📈 Interactive Graph',
        'text': '📝 AI Explanation',
        'image': '🎨 AI Illustration'
    };

    const mountRef = useRef();

    useEffect(() => {
        let calculator;
        if (type === 'graph' && mountRef.current && window.Desmos) {
            const is3D = data && data.is_3d;
            const expressions = (data && data.expressions) || (Array.isArray(data) ? data : []);

            if (is3D && typeof Desmos.Calculator3D === 'function') {
                calculator = Desmos.Calculator3D(mountRef.current, {
                    keypad: false,
                    settingsMenu: false,
                    expressions: true
                });
            } else {
                if (is3D) console.warn("Desmos.Calculator3D is not available. Falling back to 2D GraphingCalculator.");
                calculator = Desmos.GraphingCalculator(mountRef.current, { keypad: false, settingsMenu: false, expressions: true, invertedColors: false });
            }

            if (expressions && Array.isArray(expressions)) {
                expressions.forEach((expr, i) => {
                    const latex = typeof expr === 'string' ? expr : (expr.latex || expr.equation || expr.val || '');
                    if (latex) {
                        const config = { id: 'expr_' + i, latex: latex };
                        // If this is the time variable 't', set it to play one-way (forward)
                        if (latex.startsWith('t=') || latex.startsWith('t =')) {
                            config.sliderProperty = {
                                playDirection: 1,
                                repeatMode: 'LOOP_FORWARD'
                            };
                        }
                        calculator.setExpression(config);
                    }
                });
            }

            // Force multiple resizes to ensure 3D engine picks up dimensions
            setTimeout(() => { if (calculator && typeof calculator.resize === 'function') calculator.resize(); }, 50);
            setTimeout(() => { if (calculator && typeof calculator.resize === 'function') calculator.resize(); }, 500);
            setTimeout(() => { if (calculator && typeof calculator.resize === 'function') calculator.resize(); }, 2000);
        }
        return () => {
            if (calculator && typeof calculator.destroy === 'function') {
                calculator.destroy();
            }
        };
    }, [type, data]);

    return (
        <div className={`visual-block animate-fade-in ${type === 'text' ? 'text-block' : ''}`}>
            <button className="visual-delete-btn" title="Delete" onClick={onDelete}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
            </button>
            <div className="visual-block-header">
                <div className="visual-block-title">{titles[type] || 'AI Content'}</div>
            </div>
            <div className="visual-display-area" style={{ position: 'relative' }}>
                {type === 'video' ? <video src={data} controls autoPlay muted playsInline /> :
                    type === 'graph' ? <div ref={mountRef} className="graph-mount" /> :
                        type === 'image' ? <img src={data} style={{ width: '100%', height: '100%', objectFit: 'contain' }} alt="AI illustration" /> :
                            <div className="text-mount" dangerouslySetInnerHTML={{ __html: renderMarkdownWithMath(data) }} />}

                {/* Annotation Overlay Canvas - Disabled for interactive graphs and videos */}
                {type !== 'graph' && type !== 'video' && (
                    <div className="visual-overlay-container" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 10 }}>
                        <WhiteboardCanvas
                            id={`overlay_${id}`}
                            color={color}
                            isEraser={isEraser}
                            stateRef={stateRef}
                            scaleRef={scaleRef}
                            isOverlay={true}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}

function LoadingBlock({ message, type }) {
    return (
        <div className="visual-block animate-fade-in">
            <div className="visual-block-header">
                <div className="visual-block-title">✨ {type !== 'thinking' ? 'AI Generating...' : 'AI Thinking...'}</div>
            </div>
            <div className="visual-display-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111' }}>
                <div style={{ textAlign: 'center' }}>
                    <div className="spinner" style={{ width: '60px', height: '60px', borderWidth: '6px', margin: '0 auto 15px' }}></div>
                    <div className="visual-loading-text" style={{ color: 'rgba(255,255,255,0.6)', fontSize: '1.35rem' }}>{message || 'AI is thinking...'}</div>
                </div>
            </div>
        </div>
    );
}

import coursesData from '../data/courses.json';

function ExploreOverlay({ isOpen, onClose }) {
    if (!isOpen) return null;
    return (
        <div id="explore-overlay" className="explore-overlay" onClick={(e) => e.target.id === 'explore-overlay' && onClose()}>
            <div className="explore-header">
                <button className="back-btn" onClick={onClose} style={{ position: 'absolute', left: '0', display: 'flex', alignItems: 'center', gap: '8px', background: 'none', border: 'none', color: '#8ab4f8', cursor: 'pointer', fontSize: '1rem', fontWeight: '500' }}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="19" y1="12" x2="5" y2="12"></line>
                        <polyline points="12 19 5 12 12 5"></polyline>
                    </svg>
                    Back to Board
                </button>
                <div className="search-bar-container">
                    <svg className="search-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8"></circle>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                    </svg>
                    <input type="text" placeholder="Search for courses or boards..." className="search-input" />
                </div>
            </div>

            <div className="explore-content">
                {/* DESIGN BOARD SECTION */}
                <div className="section-header-row">
                    <h2>Design Board</h2>
                </div>
                <div className="boards-carousel">
                    <div className="board-card new-board-card" style={{ height: '243px', cursor: 'default' }}>
                        <div className="new-board-content">
                            <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                <line x1="3" y1="9" x2="21" y2="9"></line>
                                <line x1="9" y1="21" x2="9" y2="9"></line>
                            </svg>
                            <span>Start Designing</span>
                        </div>
                    </div>
                </div>

                {/* DYNAMIC COURSE SECTIONS */}
                {coursesData.map((section) => (
                    <div key={section.category} style={{ marginTop: '40px' }}>
                        <div className="section-header-row">
                            <h2>{section.category}</h2>
                        </div>
                        <div className="boards-carousel">
                            {section.courses.map((course) => (
                                <div key={course.id} className="board-card">
                                    <div className="board-preview" style={{ background: course.gradient }}></div>
                                    <div className="board-info">
                                        <h3>{course.title}</h3>
                                        <p>{course.description}</p>
                                        <div className="board-meta">
                                            <span>{course.tag}</span>
                                            <span>{course.author}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default Whiteboard;
