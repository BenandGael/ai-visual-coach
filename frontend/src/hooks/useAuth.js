import { useState, useEffect, useCallback } from 'react';

export function useAuth() {
    const [user, setUser] = useState(localStorage.getItem('currentUser'));
    const [userId, setUserId] = useState(localStorage.getItem('currentUserId'));

    const login = useCallback(async (username, password) => {
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await response.json();
            if (response.ok) {
                setUser(username);
                setUserId(data.user_id);
                localStorage.setItem('currentUser', username);
                localStorage.setItem('currentUserId', data.user_id);
                return { success: true };
            } else {
                return { success: false, error: data.error };
            }
        } catch (e) {
            return { success: false, error: 'Connection failed' };
        }
    }, []);

    const signup = useCallback(async (username, password) => {
        try {
            const response = await fetch('/api/signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await response.json();
            if (response.ok) {
                return { success: true };
            } else {
                return { success: false, error: data.error };
            }
        } catch (e) {
            return { success: false, error: 'Connection failed' };
        }
    }, []);

    const logout = useCallback(async () => {
        try {
            await fetch('/api/logout', { method: 'POST' });
        } catch (e) { }
        setUser(null);
        setUserId(null);
        localStorage.removeItem('currentUser');
        localStorage.removeItem('currentUserId');
    }, []);

    return { user, userId, login, signup, logout };
}
