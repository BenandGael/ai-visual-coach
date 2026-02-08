import React, { useState, useRef } from 'react';

function ResourcesModal({ onClose, updateStatus, syllabus, setSyllabus, files, setFiles, sendSyllabus, isRecording }) {
    const [isProcessing, setIsProcessing] = useState(false);
    const fileInputRef = useRef();

    const handleFileChange = () => {
        setFiles(Array.from(fileInputRef.current.files));
    };

    const handleUpdate = async () => {
        const content = syllabus.trim();
        if (!content && files.length === 0) return;

        setIsProcessing(true);
        try {
            let finalContent = content;
            if (files.length > 0) {
                const formData = new FormData();
                formData.append('text', content);
                files.forEach(f => formData.append('files', f));

                const response = await fetch('/api/context/upload', {
                    method: 'POST',
                    body: formData
                });

                if (!response.ok) throw new Error("Upload failed");
                const result = await response.json();
                if (result.error) throw new Error(result.error);
                finalContent = result.summary;
            }

            // Send immediately via WebSocket if active, otherwise stores in sessionStorage fallback
            if (sendSyllabus) {
                sendSyllabus(finalContent);
            } else {
                sessionStorage.setItem('pendingSyllabus', finalContent);
            }

            updateStatus('Context Updated', 'active');
            if (isRecording) {
                setTimeout(() => updateStatus('Listening...', 'active'), 2000);
            } else {
                setTimeout(() => updateStatus('Ready to start'), 2000);
            }
            onClose();
        } catch (e) {
            console.error("Failed to process context:", e.message);
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div id="resources-modal" className="modal" style={{ display: 'block' }}>
            <div className="modal-content" style={{ maxWidth: '600px', width: '90%' }}>
                <span
                    className="close"
                    onClick={() => !isProcessing && onClose()}
                    style={{
                        cursor: isProcessing ? 'not-allowed' : 'pointer',
                        opacity: isProcessing ? 0.5 : 1
                    }}
                >
                    &times;
                </span>
                <h2 style={{ marginBottom: '10px' }}>Class Syllabus & Resources</h2>
                <p style={{ color: '#888', marginBottom: '15px', fontSize: '0.9rem' }}>
                    Paste your syllabus, lesson plan, or any text content here. The AI will use this to guide the lesson.
                </p>
                <div style={{ marginBottom: '20px' }}>
                    <label htmlFor="pdf-upload" style={{ display: 'block', color: '#c4c7c5', marginBottom: '8px', fontSize: '0.9rem' }}>
                        Upload PDF Context (e.g. Textbook, Notes)
                    </label>
                    <input
                        type="file"
                        id="pdf-upload"
                        multiple
                        accept="application/pdf"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        style={{ display: 'block', width: '100%', color: '#c4c7c5', background: '#2a2a2a', border: 'none', padding: '10px', borderRadius: '8px' }}
                    />
                    <div id="file-list" style={{ marginTop: '10px', color: '#888', fontSize: '0.85rem' }}>
                        {files.map(f => (
                            <div key={f.name}>📄 {f.name} ({(f.size / 1024 / 1024).toFixed(2)} MB)</div>
                        ))}
                    </div>
                </div>
                <textarea
                    rows="8"
                    placeholder="Additional text instructions or paste syllabus here..."
                    value={syllabus}
                    onChange={(e) => setSyllabus(e.target.value)}
                    style={{ width: '100%', background: '#1e1e1e', border: '1px solid #333', color: '#fff', padding: '15px', borderRadius: '12px', fontFamily: "'Outfit', sans-serif", resize: 'vertical', marginBottom: '20px', fontSize: '1rem' }}
                />
                <button
                    className="btn-primary"
                    onClick={handleUpdate}
                    disabled={isProcessing}
                    style={{ width: '100%' }}
                >
                    {isProcessing ? "Processing Context..." : "Update AI Context"}
                </button>
            </div>
        </div>
    );
}

export default ResourcesModal;
