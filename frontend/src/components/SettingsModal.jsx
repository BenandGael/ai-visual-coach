import React from 'react';

const VOICE_OPTIONS = [
    { value: 'Puck', label: 'Puck (Male)', description: 'Energetic and friendly' },
    { value: 'Charon', label: 'Charon (Male)', description: 'Deep and calm' },
    { value: 'Kore', label: 'Kore (Female)', description: 'Warm and clear' },
    { value: 'Fenrir', label: 'Fenrir (Male)', description: 'Strong and confident' },
    { value: 'Aoede', label: 'Aoede (Female)', description: 'Melodic and soothing' },
];

const LANGUAGE_OPTIONS = [
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Spanish (Español)' },
    { value: 'fr', label: 'French (Français)' },
    { value: 'de', label: 'German (Deutsch)' },
    { value: 'it', label: 'Italian (Italiano)' },
    { value: 'pt', label: 'Portuguese (Português)' },
    { value: 'zh', label: 'Chinese (中文)' },
    { value: 'ja', label: 'Japanese (日本語)' },
    { value: 'ko', label: 'Korean (한국어)' },
];

const VAD_SENSITIVITY_OPTIONS = [
    { value: 'low', label: 'Low' },
    { value: 'default', label: 'Default' },
    { value: 'high', label: 'High' },
];

const labelStyle = { display: 'block', color: '#c4c7c5', marginBottom: '8px', fontSize: '0.9rem' };
const descStyle = { color: '#888', fontSize: '0.75rem', marginTop: '4px' };

function SettingsModal({
    onClose,
    voice,
    setVoice,
    language,
    setLanguage,
    startSensitivity,
    setStartSensitivity,
    endSensitivity,
    setEndSensitivity,
}) {
    return (
        <div id="settings-modal" className="modal" style={{ display: 'block' }}>
            <div className="modal-content" style={{ maxHeight: '80vh', overflowY: 'auto' }}>
                <span className="close" onClick={onClose}>&times;</span>
                <h2>Settings</h2>

                {/* Voice Selection */}
                <div className="settings-group" style={{ textAlign: 'left', marginTop: '20px' }}>
                    <label htmlFor="voice-select" style={labelStyle}>
                        AI Voice
                    </label>
                    <select
                        id="voice-select"
                        className="settings-select"
                        value={voice}
                        onChange={(e) => setVoice(e.target.value)}
                    >
                        {VOICE_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label} - {opt.description}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Language Selection */}
                <div className="settings-group" style={{ textAlign: 'left', marginTop: '20px' }}>
                    <label htmlFor="language-select" style={labelStyle}>
                        Language
                    </label>
                    <select
                        id="language-select"
                        className="settings-select"
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                    >
                        {LANGUAGE_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

                {/* Voice Activity Detection Section */}
                <div style={{ textAlign: 'left', marginTop: '28px' }}>
                    <h3 style={{ color: '#e3e3e3', fontSize: '1rem', marginBottom: '12px' }}>Voice Detection</h3>

                    <div className="settings-group" style={{ marginTop: '12px' }}>
                        <label htmlFor="start-sensitivity" style={labelStyle}>
                            Start Sensitivity
                            <span style={{ ...descStyle, display: 'block' }}>How quickly AI detects you started speaking</span>
                        </label>
                        <select
                            id="start-sensitivity"
                            className="settings-select"
                            value={startSensitivity}
                            onChange={(e) => setStartSensitivity(e.target.value)}
                        >
                            {VAD_SENSITIVITY_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>

                    <div className="settings-group" style={{ marginTop: '16px' }}>
                        <label htmlFor="end-sensitivity" style={labelStyle}>
                            End Sensitivity
                            <span style={{ ...descStyle, display: 'block' }}>How quickly AI detects you stopped speaking</span>
                        </label>
                        <select
                            id="end-sensitivity"
                            className="settings-select"
                            value={endSensitivity}
                            onChange={(e) => setEndSensitivity(e.target.value)}
                        >
                            {VAD_SENSITIVITY_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <p style={{ color: '#888', fontSize: '0.8rem', marginTop: '24px', textAlign: 'center' }}>
                    Changes take effect on next conversation
                </p>
            </div>
        </div>
    );
}

export default SettingsModal;
