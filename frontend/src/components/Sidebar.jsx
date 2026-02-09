import React, { useState, useRef, useEffect } from 'react';

function formatTimeAgo(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now - date;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
}

function Sidebar({
    user,
    onLoginClick,
    onNewBoard,
    onSettingsClick,
    onMicClick,
    isRecording,
    boardHistory,
    currentBoardId,
    onLoadBoard,
    onDeleteBoard,
    onRenameBoard,
    onExploreClick,
    status,
    isSaving
}) {
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [editTitle, setEditTitle] = useState('');
    const [menuOpenId, setMenuOpenId] = useState(null);
    const editInputRef = useRef(null);
    const menuRef = useRef(null);

    // Close menu on outside click
    useEffect(() => {
        const handleClick = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setMenuOpenId(null);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    // Focus input when editing starts
    useEffect(() => {
        if (editingId && editInputRef.current) {
            editInputRef.current.focus();
            editInputRef.current.select();
        }
    }, [editingId]);

    const handleStartRename = (board) => {
        setEditingId(board.id);
        setEditTitle(board.title);
        setMenuOpenId(null);
    };

    const handleFinishRename = () => {
        if (editingId && editTitle.trim()) {
            onRenameBoard(editingId, editTitle.trim());
        }
        setEditingId(null);
    };

    const handleDelete = (boardId) => {
        setMenuOpenId(null);
        if (window.confirm('Delete this board? This cannot be undone.')) {
            onDeleteBoard(boardId);
        }
    };

    return (
        <div className={`interaction-panel ${isCollapsed ? 'collapsed' : ''}`}>
            <div className="sidebar-header" style={{ display: 'flex', justifyContent: isCollapsed ? 'flex-end' : 'space-between', alignItems: 'center', marginBottom: '10px', paddingLeft: '10px', paddingRight: '5px' }}>
                {!isCollapsed && (
                    <span style={{ color: '#e3e3e3', fontSize: '1.2rem', fontWeight: 600, letterSpacing: '0.5px' }}>Genoo</span>
                )}
                <button
                    className="hamburger-btn"
                    id="hamburger-btn"
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    style={{ background: 'none', border: 'none', color: '#c4c7c5', cursor: 'pointer', padding: '5px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="3" y1="12" x2="21" y2="12"></line>
                        <line x1="3" y1="6" x2="21" y2="6"></line>
                        <line x1="3" y1="18" x2="21" y2="18"></line>
                    </svg>
                </button>
            </div>

            <button className="sidebar-btn" onClick={onNewBoard}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <span>New Board</span>
            </button>

            <button className="sidebar-btn explore-btn" onClick={onExploreClick} style={{ marginTop: '5px' }}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                </svg>
                <span>Explore Boards</span>
            </button>

            {/* Board History - OneNote style */}
            <div className="board-history" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', marginTop: '12px' }}>
                <div style={{ padding: '0 8px', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="my-boards-label" style={{ color: '#9aa0a6', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        My Boards
                    </span>
                    {isSaving && (
                        <span style={{ color: '#4285f4', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span className="save-dot"></span> Saving...
                        </span>
                    )}
                </div>

                {!user ? (
                    <div style={{ padding: '12px', color: '#5f6368', fontSize: '0.85rem', textAlign: 'center' }}>
                        Log in to save boards
                    </div>
                ) : boardHistory.length === 0 ? (
                    <div style={{ padding: '12px', color: '#5f6368', fontSize: '0.85rem', textAlign: 'center' }}>
                        No boards yet
                    </div>
                ) : (
                    boardHistory.map(board => (
                        <div
                            key={board.id}
                            className={`board-item ${currentBoardId === board.id ? 'active' : ''}`}
                            onClick={() => editingId !== board.id && onLoadBoard(board.id)}
                            style={{ position: 'relative' }}
                        >
                            <div style={{ flex: 1, minWidth: 0 }}>
                                {editingId === board.id ? (
                                    <input
                                        ref={editInputRef}
                                        className="board-rename-input"
                                        value={editTitle}
                                        onChange={(e) => setEditTitle(e.target.value)}
                                        onBlur={handleFinishRename}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleFinishRename();
                                            if (e.key === 'Escape') setEditingId(null);
                                        }}
                                        onClick={(e) => e.stopPropagation()}
                                    />
                                ) : (
                                    <>
                                        <div className="board-item-title">{board.title || 'Untitled Board'}</div>
                                        <div className="board-item-time">{formatTimeAgo(board.updated_at || board.created_at)}</div>
                                    </>
                                )}
                            </div>

                            {/* 3-dot menu button */}
                            <button
                                className="board-menu-btn"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setMenuOpenId(menuOpenId === board.id ? null : board.id);
                                }}
                            >
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                    <circle cx="12" cy="6" r="2" />
                                    <circle cx="12" cy="12" r="2" />
                                    <circle cx="12" cy="18" r="2" />
                                </svg>
                            </button>

                            {/* Dropdown menu */}
                            {menuOpenId === board.id && (
                                <div ref={menuRef} className="board-context-menu">
                                    <button onClick={(e) => { e.stopPropagation(); handleStartRename(board); }}>
                                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                                        Rename
                                    </button>
                                    <button className="danger" onClick={(e) => { e.stopPropagation(); handleDelete(board.id); }}>
                                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                                        Delete
                                    </button>
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>

            {/* Voice visualizer */}
            <div className="ai-section animate-fade-in" style={{ marginTop: 'auto', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '10px' }}>
                <div className="visualizer-container">
                    <div className={`visualizer-ring ${isRecording ? 'active' : ''}`}></div>
                    <div className={`visualizer-ring ${isRecording ? 'active' : ''}`}></div>
                    <div className="visualizer-circle" id="visualizer-circle"></div>
                </div>
                <div id="status" className={`status-badge ${status.type}`}>
                    {(status.text === 'Listening...' && !isRecording) ? 'Ready to start' : status.text}
                </div>
            </div>

            {/* Footer buttons */}
            <div className="sidebar-footer" style={{ paddingTop: '10px', borderTop: 'none', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <button id="mic-btn" className={`sidebar-btn ${isRecording ? 'active' : ''}`} onClick={onMicClick}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" stroke="none">
                        <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
                        <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                    </svg>
                    <span>{isRecording ? 'End Session' : 'Start Session'}</span>
                </button>

                <button className="sidebar-btn" onClick={onSettingsClick}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" stroke="none">
                        <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.488.488 0 0 0-.59.22L2.74 8.87a.49.49 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.21.08.47 0 .59-.22l1.92-3.32a.49.49 0 0 0-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"></path>
                    </svg>
                    <span>Settings</span>
                </button>

                <button className="sidebar-btn login-btn" onClick={onLoginClick}>
                    {user ? (
                        <>
                            <div style={{ width: '24px', height: '24px', background: '#4285f4', borderRadius: '50%', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.8rem', flexShrink: 0 }}>
                                {user[0].toUpperCase()}
                            </div>
                            <span>{user}</span>
                        </>
                    ) : (
                        <>
                            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                            </svg>
                            <span>Log in</span>
                        </>
                    )}
                </button>
            </div>
        </div>
    );
}

export default Sidebar;
