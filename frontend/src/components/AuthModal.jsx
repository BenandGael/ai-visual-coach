import React, { useState } from 'react';

function AuthModal({ onClose, onLogin, onSignup }) {
    const [isLoginMode, setIsLoginMode] = useState(true);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        if (isLoginMode) {
            const result = await onLogin(username, password);
            if (result.success) {
                onClose();
            } else {
                setError(result.error || 'Login failed');
            }
        } else {
            const result = await onSignup(username, password);
            if (result.success) {
                setError('');
                // Auto-login after signup
                const loginResult = await onLogin(username, password);
                if (loginResult.success) {
                    onClose();
                } else {
                    setIsLoginMode(true);
                    setError('Account created! Please log in.');
                }
            } else {
                setError(result.error || 'Signup failed');
            }
        }
        setLoading(false);
    };

    return (
        <div className="modal" style={{ display: 'block' }} onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="modal-content" style={{ maxWidth: '360px' }}>
                <span className="close" onClick={onClose}>&times;</span>
                <h2 style={{ marginBottom: '20px' }}>{isLoginMode ? 'Welcome Back' : 'Create Account'}</h2>

                {error && (
                    <div style={{
                        padding: '8px 12px',
                        marginBottom: '16px',
                        background: 'rgba(242, 139, 130, 0.12)',
                        border: '1px solid rgba(242, 139, 130, 0.3)',
                        borderRadius: '8px',
                        color: '#f28b82',
                        fontSize: '0.85rem'
                    }}>
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <input
                        type="text"
                        placeholder="Username"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        autoFocus
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--input-bg)',
                            color: 'var(--text-primary)',
                            fontSize: '0.95rem',
                            outline: 'none'
                        }}
                    />
                    <input
                        type="password"
                        placeholder="Password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--input-bg)',
                            color: 'var(--text-primary)',
                            fontSize: '0.95rem',
                            outline: 'none'
                        }}
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            padding: '12px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#4285f4',
                            color: '#fff',
                            fontSize: '0.95rem',
                            fontWeight: 600,
                            cursor: loading ? 'wait' : 'pointer',
                            transition: 'background 0.2s',
                            opacity: loading ? 0.7 : 1
                        }}
                    >
                        {loading ? '...' : (isLoginMode ? 'Log in' : 'Sign up')}
                    </button>
                </form>

                <p
                    style={{ marginTop: '16px', fontSize: '0.85rem', color: '#8ab4f8', cursor: 'pointer', textAlign: 'center' }}
                    onClick={() => { setIsLoginMode(!isLoginMode); setError(''); }}
                >
                    {isLoginMode ? "Don't have an account? Sign up" : 'Already have an account? Log in'}
                </p>
            </div>
        </div>
    );
}

export default AuthModal;
