import { useState, useRef, useCallback, useEffect } from 'react';
import { floatTo16BitPCM, downsampleBuffer } from '../utils';
import html2canvas from 'html2canvas';

export function useAudio({
    updateStatus,
    whiteboardRef,
    sessionId,
    voice = 'Puck',
    language = 'en',
    startSensitivity = 'default',
    endSensitivity = 'default',
}) {
    const [isRecording, setIsRecording] = useState(false);
    const isRecordingRef = useRef(false);

    useEffect(() => {
        isRecordingRef.current = isRecording;
    }, [isRecording]);

    const audioContextRef = useRef(null);
    const streamRef = useRef(null);
    const processorRef = useRef(null);
    const wsRef = useRef(null);
    const frameIntervalRef = useRef(null);
    const activeSourcesRef = useRef([]);
    const nextStartTimeRef = useRef(0);
    const isCapturingFrameRef = useRef(false);

    const targetSampleRate = 16000;
    const responseSampleRate = 24000;

    const stopPlayback = useCallback(() => {
        activeSourcesRef.current.forEach(s => { try { s.stop(); } catch (e) { } });
        activeSourcesRef.current = [];
        nextStartTimeRef.current = 0;
    }, []);

    const playAudioChunk = useCallback((arrayBuffer) => {
        if (!audioContextRef.current) return;

        const int16 = new Int16Array(arrayBuffer);
        const float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;

        const audioBuffer = audioContextRef.current.createBuffer(1, float32.length, responseSampleRate);
        audioBuffer.getChannelData(0).set(float32);

        const source = audioContextRef.current.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContextRef.current.destination);
        activeSourcesRef.current.push(source);
        source.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter(s => s !== source);
        };

        const now = audioContextRef.current.currentTime;
        if (nextStartTimeRef.current < now) nextStartTimeRef.current = now + 0.05;
        source.start(nextStartTimeRef.current);
        nextStartTimeRef.current += audioBuffer.duration;

        // Visualizer pulse for playback
        const visualizerCircle = document.getElementById('visualizer-circle');
        if (visualizerCircle) {
            visualizerCircle.style.transform = `scale(${1 + Math.random() * 0.2})`;
            setTimeout(() => { if (visualizerCircle) visualizerCircle.style.transform = 'scale(1)'; }, 100);
        }
    }, []);

    const captureAndSendFrame = useCallback(async () => {
        if (!isRecordingRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || isCapturingFrameRef.current) return;

        // CRITICAL: Skip capture if user is currently drawing to prevent lag
        if (whiteboardRef.current?.isDrawing && whiteboardRef.current.isDrawing()) return;

        const rootElement = document.querySelector('.teacher-layout');
        if (!rootElement) return;
        isCapturingFrameRef.current = true;

        try {
            // Capture EXACTLY what the user sees on their screen (Whole App)
            // scale: 1.0 for performance on iPad
            const canvas = await html2canvas(rootElement, {
                backgroundColor: '#1e1f20',
                scale: 1,
                logging: false,
                useCORS: true,
                allowTaint: true,
                x: 0,
                y: 0,
                width: rootElement.clientWidth,
                height: rootElement.clientHeight,
                onclone: (clonedDoc) => {
                    // Capture current frames from all playing videos in the clone
                    const originalVideos = rootElement.querySelectorAll('video');
                    const clonedVideos = clonedDoc.querySelectorAll('video');
                    originalVideos.forEach((video, i) => {
                        if (clonedVideos[i]) {
                            const canvas = document.createElement('canvas');
                            canvas.width = video.videoWidth;
                            canvas.height = video.videoHeight;
                            const ctx = canvas.getContext('2d');
                            try {
                                ctx.drawImage(video, 0, 0);
                                const img = clonedDoc.createElement('img');
                                img.src = canvas.toDataURL();
                                img.style.width = '100%';
                                img.style.height = '100%';
                                img.style.objectFit = 'contain';
                                clonedVideos[i].replaceWith(img);
                            } catch (e) { }
                        }
                    });
                }
            });

            // Gemini Multimodal Live prefers 1280x960 (4:3) or similar
            const frameWidth = 1280;
            const frameHeight = 960;
            const finalCanvas = document.createElement('canvas');
            finalCanvas.width = frameWidth;
            finalCanvas.height = frameHeight;
            const ctx = finalCanvas.getContext('2d');

            ctx.fillStyle = '#1e1f20';
            ctx.fillRect(0, 0, frameWidth, frameHeight);

            // Center the screenshot in the frame
            const s = Math.min(frameWidth / canvas.width, frameHeight / canvas.height);
            const ox = (frameWidth - canvas.width * s) / 2;
            const oy = (frameHeight - canvas.height * s) / 2;

            ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, ox, oy, canvas.width * s, canvas.height * s);

            const base64Data = finalCanvas.toDataURL('image/jpeg', 0.8).split(',')[1];
            wsRef.current.send(JSON.stringify({
                type: 'image',
                data: base64Data
            }));
        } catch (e) {
            console.warn("Screen capture failed:", e);
        } finally {
            isCapturingFrameRef.current = false;
        }
    }, []);

    const handleServerMessage = useCallback((data) => {
        if (data instanceof ArrayBuffer) {
            playAudioChunk(data);
        } else if (typeof data === 'string') {
            try {
                const msg = JSON.parse(data);
                if (msg.type === 'interrupted') stopPlayback();
                else if (['video', 'graph', 'text', 'image'].includes(msg.type)) {
                    whiteboardRef.current?.addVisualBlock(msg.type, msg.url || msg.data || msg.content);
                } else if (msg.type === 'processing') {
                    whiteboardRef.current?.showLoading(msg.message, msg.subType);
                } else if (msg.type === 'failed') {
                    whiteboardRef.current?.hideLoading(msg.subType);
                }
            } catch (e) { }
        } else if (data instanceof Blob) {
            data.arrayBuffer().then(buf => playAudioChunk(buf));
        }
    }, [playAudioChunk, stopPlayback, whiteboardRef]);

    const stopConversation = useCallback(() => {
        setIsRecording(false);
        isRecordingRef.current = false;
        updateStatus('Ready to start');
        if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
        if (processorRef.current) processorRef.current.disconnect();
        if (audioContextRef.current) audioContextRef.current.close();
        audioContextRef.current = null;
        streamRef.current = null;
        if (wsRef.current) wsRef.current.close();
        if (frameIntervalRef.current) clearInterval(frameIntervalRef.current);
    }, [updateStatus]);

    const startConversation = useCallback(async () => {
        try {
            updateStatus('Connecting...', 'active');
            const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const params = new URLSearchParams({
                sessionId,
                voice,
                language,
                startSensitivity,
                endSensitivity,
            });
            const wsUrl = `${protocol}//${window.location.host}/api/ws/teacher?${params.toString()}`;
            const ws = new WebSocket(wsUrl);
            wsRef.current = ws;
            ws.binaryType = 'arraybuffer';

            ws.onopen = async () => {
                updateStatus('Listening...', 'active');
                setIsRecording(true);
                isRecordingRef.current = true;

                if (!audioContextRef.current) {
                    audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)({
                        sampleRate: targetSampleRate
                    });
                }

                streamRef.current = await navigator.mediaDevices.getUserMedia({
                    audio: { echoCancellation: true, noiseSuppression: true }
                });

                const input = audioContextRef.current.createMediaStreamSource(streamRef.current);
                processorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);

                processorRef.current.onaudioprocess = (e) => {
                    const inputData = e.inputBuffer.getChannelData(0);

                    // Update visualizer circle scaling
                    const visualizerCircle = document.getElementById('visualizer-circle');
                    if (visualizerCircle) {
                        let sum = 0;
                        for (let i = 0; i < inputData.length; i++) sum += inputData[i] * inputData[i];
                        const scale = 1 + (Math.sqrt(sum / inputData.length) * 5);
                        requestAnimationFrame(() => {
                            if (visualizerCircle) visualizerCircle.style.transform = `scale(${Math.min(scale, 1.8)})`;
                        });
                    }

                    let audioData = inputData;
                    if (audioContextRef.current.sampleRate > targetSampleRate * 1.5) {
                        audioData = downsampleBuffer(inputData, audioContextRef.current.sampleRate, targetSampleRate);
                    }
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(floatTo16BitPCM(audioData));
                    }
                };

                const muteNode = audioContextRef.current.createGain();
                muteNode.gain.value = 0;
                input.connect(processorRef.current);
                processorRef.current.connect(muteNode);
                muteNode.connect(audioContextRef.current.destination);

                const pending = sessionStorage.getItem('pendingSyllabus');
                if (pending) ws.send(JSON.stringify({ type: 'syllabus_update', content: pending }));

                // Send frame every 3 seconds - Reduced frequency for iPad stability
                // captureAndSendFrame now internally checks if drawing is active
                frameIntervalRef.current = setInterval(captureAndSendFrame, 3000);
            };

            ws.onmessage = (event) => handleServerMessage(event.data);
            ws.onerror = () => { updateStatus('Connection Error'); stopConversation(); };
            ws.onclose = () => stopConversation();

        } catch (err) {
            updateStatus('Error: ' + err.message);
            stopConversation();
        }
    }, [sessionId, updateStatus, stopConversation, handleServerMessage, captureAndSendFrame, voice, language, startSensitivity, endSensitivity]);

    const toggleConversation = useCallback(() => {
        if (isRecording) {
            stopConversation();
        } else {
            startConversation();
        }
    }, [isRecording, stopConversation, startConversation]);

    const sendSyllabus = useCallback((content) => {
        if (!content) return;
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'syllabus_update', content }));
        } else {
            sessionStorage.setItem('pendingSyllabus', content);
        }
    }, []);

    return { isRecording, toggleConversation, stopConversation, sendSyllabus, captureAndSendFrame };
}
