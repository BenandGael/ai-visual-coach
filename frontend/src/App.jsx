import React, { useState, useEffect, useCallback, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Whiteboard from './components/Whiteboard';
import AuthModal from './components/AuthModal';
import SettingsModal from './components/SettingsModal';
import LogoutModal from './components/LogoutModal';
import ResourcesModal from './components/ResourcesModal';
import { useAuth } from './hooks/useAuth';
import { useAudio } from './hooks/useAudio';
import { createBoard, fetchBoardHistory, loadBoard, saveBoard, deleteBoard, renameBoard } from './services/api';

function App() {
  const { user, userId, logout, login, signup } = useAuth();
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);
  const [isSettingsModalOpen, setSettingsModalOpen] = useState(false);
  const [isLogoutModalOpen, setLogoutModalOpen] = useState(false);
  const [isResourcesModalOpen, setResourcesModalOpen] = useState(false);
  const [isExploreOpen, setExploreOpen] = useState(false);
  const [currentBoardId, setCurrentBoardId] = useState(null);
  const [boardHistory, setBoardHistory] = useState([]);
  const [status, setStatus] = useState({ text: 'Ready to start', type: '' });
  const [isSaving, setIsSaving] = useState(false);
  const [voice, setVoice] = useState(localStorage.getItem('selectedVoice') || 'Puck');
  const [language, setLanguage] = useState(localStorage.getItem('selectedLanguage') || 'en');
  const [startSensitivity, setStartSensitivity] = useState(localStorage.getItem('startSensitivity') || 'default');
  const [endSensitivity, setEndSensitivity] = useState(localStorage.getItem('endSensitivity') || 'default');
  const [resourceContent, setResourceContent] = useState('');
  const [resourceFiles, setResourceFiles] = useState([]);
  const [isHelpOpen, setHelpOpen] = useState(false);
  const [helpPositions, setHelpPositions] = useState({});
  const [guestSessionId, setGuestSessionId] = useState(Math.random().toString(36).substring(2, 15));

  const updateHelpPositions = useCallback(() => {
    const ids = [
      'help-btn', 'resource-btn', 'color-picker', 'eraser-btn',
      'undo-btn', 'clear-btn', 'hamburger-btn', 'mic-btn', 'whiteboard-canvas-area'
    ];
    const positions = {};
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        const rect = el.getBoundingClientRect();
        positions[id] = {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          centerX: rect.left + rect.width / 2,
          centerY: rect.top + rect.height / 2
        };
      }
    });
    setHelpPositions(positions);
  }, []);

  useEffect(() => {
    if (isHelpOpen) {
      updateHelpPositions();
      window.addEventListener('resize', updateHelpPositions);
    } else {
      window.removeEventListener('resize', updateHelpPositions);
    }
    return () => window.removeEventListener('resize', updateHelpPositions);
  }, [isHelpOpen, updateHelpPositions]);

  // Toggle help mode class on body for overflow control
  useEffect(() => {
    if (isHelpOpen) {
      document.body.classList.add('help-active');
    } else {
      document.body.classList.remove('help-active');
    }
  }, [isHelpOpen]);

  const whiteboardRef = useRef();
  const autoSaveTimerRef = useRef(null);
  const currentBoardIdRef = useRef(null);


  // Keep ref in sync
  useEffect(() => {
    currentBoardIdRef.current = currentBoardId;
  }, [currentBoardId]);

  const updateStatus = useCallback((text, type = '') => {
    setStatus({ text, type });
  }, []);

  const refreshHistory = useCallback(async (uid) => {
    if (!uid) return;
    const history = await fetchBoardHistory(uid);
    setBoardHistory(history);
  }, []);

  useEffect(() => {
    if (userId) {
      refreshHistory(userId);
    } else {
      // If not logged in, ensure context is cleared on mount/refresh
      setResourceContent('');
      setResourceFiles([]);
      sessionStorage.removeItem('pendingSyllabus');
    }
  }, [userId, refreshHistory]);

  const { isRecording, toggleConversation, stopConversation, sendSyllabus, captureAndSendFrame } = useAudio({
    updateStatus,
    whiteboardRef,
    sessionId: userId ? (currentBoardId || 'default') : guestSessionId,
    voice,
    language,
    startSensitivity,
    endSensitivity,
  });

  // ---- Board management ----

  // Get serialized board data from whiteboard
  const getBoardData = useCallback(() => {
    if (!whiteboardRef.current || !whiteboardRef.current.getData) return null;
    return whiteboardRef.current.getData();
  }, []);

  // Auto-save current board (every 30 seconds if there's a board loaded)
  const doAutoSave = useCallback(async () => {
    const boardId = currentBoardIdRef.current;
    if (!boardId || !userId) return;
    const data = getBoardData();
    if (!data) return;
    setIsSaving(true);
    await saveBoard(boardId, data);
    setIsSaving(false);
  }, [userId, getBoardData]);

  // Start auto-save timer
  useEffect(() => {
    if (currentBoardId && userId) {
      autoSaveTimerRef.current = setInterval(doAutoSave, 30000);
    }
    return () => {
      if (autoSaveTimerRef.current) {
        clearInterval(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [currentBoardId, userId, doAutoSave]);

  // Save before unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      const boardId = currentBoardIdRef.current;
      if (boardId && userId) {
        const data = getBoardData();
        if (data) {
          // Use sendBeacon for reliable save on page close
          const blob = new Blob([JSON.stringify({ data })], { type: 'application/json' });
          navigator.sendBeacon(`/api/boards/${boardId}`, blob);
        }
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [userId, getBoardData]);

  const handleNewBoard = useCallback(async () => {
    setExploreOpen(false);
    stopConversation();
    // Save current board first
    if (currentBoardId && userId) {
      const data = getBoardData();
      if (data) await saveBoard(currentBoardId, data);
    }

    if (userId) {
      // Create new board in DB
      const result = await createBoard(userId, 'Untitled Board', '');
      if (result && result.id) {
        setCurrentBoardId(result.id);
        await refreshHistory(userId);
      }
    } else {
      setCurrentBoardId(null);
      setGuestSessionId(Math.random().toString(36).substring(2, 15));
    }

    // Clear AI session state
    setResourceContent('');
    setResourceFiles([]);
    sessionStorage.removeItem('pendingSyllabus');

    // Clear whiteboard
    if (whiteboardRef.current && whiteboardRef.current.clearAll) {
      whiteboardRef.current.clearAll();
    } else {
      window.location.reload();
    }
  }, [currentBoardId, userId, getBoardData, refreshHistory, stopConversation]);

  const handleLoadBoard = useCallback(async (boardId) => {
    if (currentBoardId === boardId) return;

    stopConversation();

    // Save current board first
    if (currentBoardId && userId) {
      const data = getBoardData();
      if (data) await saveBoard(currentBoardId, data);
    }

    const board = await loadBoard(boardId);
    if (board && whiteboardRef.current) {
      setCurrentBoardId(board.id);
      whiteboardRef.current.loadData(board.data);
    }
  }, [currentBoardId, userId, getBoardData, stopConversation]);

  const handleDeleteBoard = useCallback(async (boardId) => {
    const ok = await deleteBoard(boardId);
    if (ok) {
      if (currentBoardId === boardId) {
        setCurrentBoardId(null);
        if (whiteboardRef.current && whiteboardRef.current.clearAll) {
          whiteboardRef.current.clearAll();
        }
      }
      await refreshHistory(userId);
    }
  }, [currentBoardId, userId, refreshHistory]);

  const handleRenameBoard = useCallback(async (boardId, title) => {
    const ok = await renameBoard(boardId, title);
    if (ok) {
      await refreshHistory(userId);
    }
  }, [userId, refreshHistory]);

  // Auto-create first board when user logs in and has no boards
  useEffect(() => {
    if (userId && boardHistory.length === 0 && !currentBoardId) {
      createBoard(userId, 'Untitled Board', '').then((result) => {
        if (result && result.id) {
          setCurrentBoardId(result.id);
          refreshHistory(userId);
        }
      });
    } else if (userId && boardHistory.length > 0 && !currentBoardId) {
      // Load the most recent board
      handleLoadBoard(boardHistory[0].id);
    }
  }, [userId, boardHistory.length]); // intentionally sparse deps



  return (
    <div className="teacher-layout">
      <Sidebar
        user={user}
        onLoginClick={() => {
          if (isRecording) toggleConversation();
          user ? setLogoutModalOpen(true) : setAuthModalOpen(true);
        }}
        onNewBoard={handleNewBoard}
        onSettingsClick={() => setSettingsModalOpen(true)}
        onMicClick={toggleConversation}
        onExploreClick={() => setExploreOpen(true)}
        isRecording={isRecording}
        boardHistory={boardHistory}
        currentBoardId={currentBoardId}
        onLoadBoard={handleLoadBoard}
        onDeleteBoard={handleDeleteBoard}
        onRenameBoard={handleRenameBoard}
        status={status}
        isSaving={isSaving}
      />

      <Whiteboard
        ref={whiteboardRef}
        isExploreOpen={isExploreOpen}
        setExploreOpen={setExploreOpen}
        onResourceClick={() => setResourcesModalOpen(true)}
        setHelpOpen={setHelpOpen}
        captureAndSendFrame={captureAndSendFrame}
      />

      {isHelpOpen && (
        <div className="help-overlay animate-fade-in" onClick={() => setHelpOpen(false)}>
          {/* Toolbar Items - Staggered Y offsets */}
          {helpPositions['help-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['help-btn'].top + 60, left: helpPositions['help-btn'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Help</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>This Guide</div></div>
            </div>
          )}

          {helpPositions['resource-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['resource-btn'].top + 120, left: helpPositions['resource-btn'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-75px', left: '50%', height: '60px', width: '2px', background: '#4285f4', transform: 'translateX(-50%)' }}></div>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Resources</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>Upload Syllabus & Files</div></div>
            </div>
          )}

          {helpPositions['color-picker'] && (
            <div className="help-annotation" style={{ top: helpPositions['color-picker'].top + 60, left: helpPositions['color-picker'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Colors</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>Switch Pen Color</div></div>
            </div>
          )}

          {helpPositions['eraser-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['eraser-btn'].top + 120, left: helpPositions['eraser-btn'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-75px', left: '50%', height: '60px', width: '2px', background: '#4285f4', transform: 'translateX(-50%)' }}></div>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Eraser</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>Toggle Eraser</div></div>
            </div>
          )}

          {helpPositions['undo-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['undo-btn'].top + 60, left: helpPositions['undo-btn'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Undo</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>Undo Stroke</div></div>
            </div>
          )}

          {helpPositions['clear-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['clear-btn'].top + 120, left: helpPositions['clear-btn'].centerX, transform: 'translateX(-50%)' }}>
              <div className="help-arrow" style={{ top: '-75px', left: '50%', height: '60px', width: '2px', background: '#4285f4', transform: 'translateX(-50%)' }}></div>
              <div className="help-arrow" style={{ top: '-15px', left: '50%', transform: 'translateX(-50%)', borderBottomColor: '#4285f4', borderWidth: '0 10px 15px 10px' }}></div>
              <div className="help-text"><strong>Clear</strong><div style={{ fontSize: '0.8rem', color: '#ccc' }}>Reset Board</div></div>
            </div>
          )}

          {/* Sidebar Items */}
          {helpPositions['hamburger-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['hamburger-btn'].top + 10, left: helpPositions['hamburger-btn'].left + 60 }}>
              <div className="help-arrow" style={{ left: '-15px', top: '10px', borderRightColor: '#4285f4', borderWidth: '10px 15px 10px 0' }}></div>
              <div className="help-text"><strong>Menu</strong><div style={{ fontSize: '0.8rem', marginTop: '5px', color: '#ccc' }}>Board History & Settings</div></div>
            </div>
          )}

          {helpPositions['mic-btn'] && (
            <div className="help-annotation" style={{ top: helpPositions['mic-btn'].centerY, left: helpPositions['mic-btn'].left + helpPositions['mic-btn'].width + 20, transform: 'translateY(-50%)' }}>
              <div className="help-arrow" style={{ left: '-15px', top: '50%', transform: 'translateY(-50%)', borderRightColor: '#4285f4', borderWidth: '10px 15px 10px 0' }}></div>
              <div className="help-text"><strong>Start/End Session</strong><div style={{ fontSize: '0.8rem', marginTop: '5px', color: '#ccc' }}>Speak with AI Tutor</div></div>
            </div>
          )}

          {/* Introduction Section - Centered */}
          <div className="help-annotation" style={{ top: '45%', left: '50%', transform: 'translate(-50%, -50%)', width: '90%', maxWidth: '600px' }}>
            <div className="help-text" style={{ textAlign: 'center', background: 'rgba(52, 168, 83, 0.2)', border: '1px solid #34a853', padding: '20px', whiteSpace: 'normal', borderRadius: '24px' }}>
              <strong style={{ fontSize: '2rem', display: 'block', marginBottom: '12px', color: '#34a853' }}>Welcome to AI Visual Coach</strong>
              <div style={{ fontSize: '1.1rem', color: '#fff', lineHeight: '1.6' }}>
                Your real-time STEM tutor. <strong>Talk to the AI</strong>, sketch your ideas on the board, and upload resources to learn with interactive visual guides.
              </div>
            </div>
          </div>

          {/* Canvas Area Item - Moved down */}
          {helpPositions['whiteboard-canvas-area'] && (
            <div className="help-annotation" style={{ top: '65%', left: '50%', transform: 'translate(-50%, -50%)', width: '90%', maxWidth: '600px' }}>
              <div className="help-text" style={{ padding: '20px', background: 'rgba(66, 133, 244, 0.15)', borderStyle: 'dashed', borderWidth: '2px', whiteSpace: 'normal', textAlign: 'center' }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '10px' }}>🎨 Drawing Area</div>
                <p style={{ margin: 0, fontSize: '1.1rem', color: '#fff', lineHeight: '1.5' }}>
                  This is your workspace. You can draw anywhere on the infinite canvas!
                </p>
                <div style={{ fontSize: '0.9rem', marginTop: '10px', color: '#a8c7fa' }}>
                  The AI Tutor automatically monitors this area to provide real-time feedback.
                </div>
              </div>
            </div>
          )}

          <div className="help-dismiss">Click anywhere to start</div>
        </div>
      )}

      {isAuthModalOpen && (
        <AuthModal
          onClose={() => setAuthModalOpen(false)}
          onLogin={login}
          onSignup={signup}
        />
      )}

      {isSettingsModalOpen && (
        <SettingsModal
          onClose={() => setSettingsModalOpen(false)}
          voice={voice}
          setVoice={(v) => { setVoice(v); localStorage.setItem('selectedVoice', v); }}
          language={language}
          setLanguage={(l) => { setLanguage(l); localStorage.setItem('selectedLanguage', l); }}
          startSensitivity={startSensitivity}
          setStartSensitivity={(v) => { setStartSensitivity(v); localStorage.setItem('startSensitivity', v); }}
          endSensitivity={endSensitivity}
          setEndSensitivity={(v) => { setEndSensitivity(v); localStorage.setItem('endSensitivity', v); }}
        />
      )}

      {isLogoutModalOpen && (
        <LogoutModal
          onClose={() => setLogoutModalOpen(false)}
          onConfirm={() => { logout(); setLogoutModalOpen(false); setCurrentBoardId(null); setBoardHistory([]); }}
        />
      )}

      {isResourcesModalOpen && (
        <ResourcesModal
          onClose={() => setResourcesModalOpen(false)}
          updateStatus={updateStatus}
          syllabus={resourceContent}
          setSyllabus={setResourceContent}
          files={resourceFiles}
          setFiles={setResourceFiles}
          sendSyllabus={sendSyllabus}
          isRecording={isRecording}
        />
      )}
    </div>
  );
}

export default App;
